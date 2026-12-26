import { createHash, randomBytes, randomInt, randomUUID, scrypt, timingSafeEqual } from 'crypto';
import { and, eq, gt, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm';
import type { SignupMethod } from '../lib/identifiers.ts';
import { db } from './index.ts';
import { credentials, events, hubFollows, hubs, interactions, notifications, savedTrips, sessions, tickets, users } from './schema.ts';

// Accounts that sign in with a password. Google accounts have no row in `credentials`.

const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_FAILED = 10;
const LOCK_MS = 10 * 60 * 1000;
/** Tells our tokens from Google's. */
export const TOKEN_PREFIX = 'mv_';

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const derive = (password: string, salt: Buffer) => new Promise<Buffer>((resolve, reject) => {
  scrypt(password.normalize('NFKC'), salt, 32, SCRYPT, (err, key) => (err ? reject(err) : resolve(key)));
});
async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await derive(password, salt)).toString('hex')}`;
}
async function verifyPassword(password: string, stored: string) {
  const [salt, key] = stored.split(':').map((part) => Buffer.from(part, 'hex'));
  return timingSafeEqual(await derive(password, salt), key);
}
// Checked when the account does not exist, so that both cases take equally long.
const DUMMY_HASH = `${'0'.repeat(32)}:${'0'.repeat(64)}`;

// No 0/O or 1/I/L: people copy the code by hand.
const LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const newRecoveryCode = () =>
  Array.from({ length: 4 }, () => Array.from({ length: 5 }, () => LETTERS[randomInt(LETTERS.length)]).join('')).join('-');
/** The code is random, so a plain hash is enough. */
const hashRecovery = (code: string) => sha256(code.toUpperCase().replace(/[^A-Z0-9]/g, ''));

export async function createSession(userId: number) {
  const token = TOKEN_PREFIX + randomBytes(32).toString('base64url');
  await db.insert(sessions).values({ tokenHash: sha256(token), userId, expiresAt: new Date(Date.now() + SESSION_MS) });
  return token;
}

export async function sessionUser(token: string) {
  const [row] = await db.select({ user: users, session: sessions }).from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, sha256(token)), gt(sessions.expiresAt, new Date()))).limit(1);
  if (!row) return null;
  // Someone who keeps using the app stays signed in.
  if (row.session.expiresAt.getTime() - Date.now() < SESSION_MS / 2) {
    await db.update(sessions).set({ expiresAt: new Date(Date.now() + SESSION_MS) }).where(eq(sessions.tokenHash, row.session.tokenHash));
  }
  return row.user;
}

export const endSession = (token: string) => db.delete(sessions).where(eq(sessions.tokenHash, sha256(token)));

interface NewAccount {
  method: SignupMethod;
  identifier: string;
  name: string;
  password: string;
}

/** Returns null when the e-mail, phone or username is taken. */
export async function registerAccount({ method, identifier, name, password }: NewAccount) {
  const passwordHash = await hashPassword(password);
  const recoveryCode = newRecoveryCode();
  const user = await db.transaction(async (tx) => {
    const [taken] = await tx.select({ id: credentials.userId }).from(credentials).where(eq(credentials.identifier, identifier));
    if (taken) return null;
    const [created] = await tx.insert(users).values({
      uid: `local:${randomUUID()}`,
      name,
      // Not verified: these are shown to the user and admins, and never grant anything.
      email: method === 'email' ? identifier : null,
      phone: method === 'phone' ? identifier : null,
    }).returning();
    await tx.insert(credentials).values({ userId: created.id, method, identifier, passwordHash, recoveryHash: hashRecovery(recoveryCode) });
    return created;
  });
  return user && { user, recoveryCode };
}

type LoginResult = { user: typeof users.$inferSelect } | { error: 'WRONG' | 'LOCKED' };

export async function login(identifier: string | null, password: string): Promise<LoginResult> {
  const [row] = identifier
    ? await db.select({ user: users, cred: credentials }).from(credentials)
      .innerJoin(users, eq(credentials.userId, users.id)).where(eq(credentials.identifier, identifier))
    : [];
  if (row?.cred.lockedUntil && row.cred.lockedUntil > new Date()) return { error: 'LOCKED' };
  const correct = await verifyPassword(password, row?.cred.passwordHash ?? DUMMY_HASH);
  if (!row) return { error: 'WRONG' };
  if (!correct) {
    // Counted in the database, so parallel guesses and several servers share one limit.
    const [{ failed }] = await db.update(credentials).set({ failedAttempts: sql`${credentials.failedAttempts} + 1` })
      .where(eq(credentials.userId, row.user.id)).returning({ failed: credentials.failedAttempts });
    if (failed >= MAX_FAILED) {
      await db.update(credentials).set({ failedAttempts: 0, lockedUntil: new Date(Date.now() + LOCK_MS) }).where(eq(credentials.userId, row.user.id));
    }
    return { error: 'WRONG' };
  }
  await db.update(credentials).set({ failedAttempts: 0, lockedUntil: null }).where(eq(credentials.userId, row.user.id));
  return { user: row.user };
}

/** Sets a new password, signs every device out and replaces the used recovery code. */
async function replacePassword(userId: number, password: string) {
  const recoveryCode = newRecoveryCode();
  const passwordHash = await hashPassword(password);
  await db.transaction(async (tx) => {
    await tx.update(credentials).set({ passwordHash, recoveryHash: hashRecovery(recoveryCode), failedAttempts: 0, lockedUntil: null })
      .where(eq(credentials.userId, userId));
    await tx.delete(sessions).where(eq(sessions.userId, userId));
  });
  return recoveryCode;
}

export async function resetPassword(identifier: string | null, recoveryCode: string, password: string) {
  if (!identifier) return null;
  const [cred] = await db.select().from(credentials).where(eq(credentials.identifier, identifier));
  if (!cred || !timingSafeEqual(Buffer.from(hashRecovery(recoveryCode)), Buffer.from(cred.recoveryHash))) return null;
  const [user] = await db.select().from(users).where(eq(users.id, cred.userId));
  return { user, recoveryCode: await replacePassword(cred.userId, password) };
}

export async function changePassword(userId: number, current: string, password: string) {
  const [cred] = await db.select().from(credentials).where(eq(credentials.userId, userId));
  if (!cred || !(await verifyPassword(current, cred.passwordHash))) return null;
  return replacePassword(userId, password);
}

export async function signInMethod(userId: number) {
  const [cred] = await db.select({ method: credentials.method, identifier: credentials.identifier }).from(credentials).where(eq(credentials.userId, userId));
  return cred ?? null;
}

/** For an admin helping someone who lost theirs. Returns null for a Google account. */
export async function renewRecoveryCode(userId: number) {
  const recoveryCode = newRecoveryCode();
  const [updated] = await db.update(credentials).set({ recoveryHash: hashRecovery(recoveryCode) })
    .where(eq(credentials.userId, userId)).returning({ id: credentials.userId });
  return updated ? recoveryCode : null;
}

/**
 * Removes a person's data. The row itself stays, without a name or contact
 * details, because sold tickets and past events refer to it.
 * Returns false while the user still has published events that are not over.
 */
export async function deleteAccount(userId: number): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [active] = await tx.select({ id: events.id }).from(events).where(and(
      eq(events.organizerId, userId), eq(events.status, 'PUBLISHED'),
      or(isNull(events.startTime), sql`coalesce(${events.endTime}, ${events.startTime}) >= now()`),
    )).limit(1);
    if (active) return false;

    const followed = tx.select({ id: hubFollows.hubId }).from(hubFollows).where(eq(hubFollows.userId, userId));
    await tx.update(hubs).set({ followersCount: sql`greatest(0, ${hubs.followersCount} - 1)` }).where(inArray(hubs.id, followed));
    await tx.delete(hubFollows).where(eq(hubFollows.userId, userId));
    await tx.delete(interactions).where(eq(interactions.userId, userId));
    await tx.delete(notifications).where(eq(notifications.userId, userId));
    await tx.delete(savedTrips).where(eq(savedTrips.userId, userId));
    await tx.delete(credentials).where(eq(credentials.userId, userId));
    await tx.delete(sessions).where(eq(sessions.userId, userId));
    // Unused tickets are given up, so that their seats can be sold again.
    await tx.update(tickets).set({ paymentStatus: sql`CASE WHEN ${tickets.amount} > 0 THEN 'REFUND_PENDING' ELSE 'CANCELLED' END` })
      .where(and(
        eq(tickets.userId, userId), eq(tickets.paymentStatus, 'PAID'), isNull(tickets.checkedInAt),
        inArray(tickets.eventId, tx.select({ id: events.id }).from(events).where(or(isNull(events.startTime), gt(events.startTime, new Date())))),
      ));
    await tx.update(users).set({
      uid: `deleted:${randomUUID()}`, name: 'کاربر حذف‌شده', email: null, phone: null, role: 'USER', preferences: [], points: 0,
      lat: null, lng: null, website: null, instagram: null, telegram: null, twitter: null, coverImage: null, bio: null,
    }).where(eq(users.id, userId));
    return true;
  });
}

export const deleteExpiredSessions = () => db.delete(sessions).where(lt(sessions.expiresAt, new Date()));

/** Everyone except deleted accounts. */
export const existingAccount = () => ne(sql`left(${users.uid}, 8)`, 'deleted:');
