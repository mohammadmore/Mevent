import crypto from 'crypto';
import { and, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { credentials, sessions, users } from '../db/schema.ts';
import type { PasswordMethod } from '../lib/identifiers.ts';
import { createUserWithInvite } from './accounts.ts';
import { clearRateLimit, hitRateLimit, rateLimitCount } from '../lib/sharedStore.ts';

// Accounts that sign in with an e-mail or a username and a password.
//
// The e-mail is not verified, so it is only a sign-in name: it grants nothing and nothing is sent to
// it. A forgotten password is replaced with the recovery code shown once at sign-up.

type User = typeof users.$inferSelect;

// Wrong passwords. One address may be wrong 10 times in 10 minutes. Many addresses together lock the
// account only for addresses it was never used from, so nobody can keep its owner out.
const MAX_FAILED = 10;
const MAX_FAILED_ALL = 100;
const LOCK_MS = 10 * 60_000;

const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const derive = (password: string, salt: Buffer) => new Promise<Buffer>((resolve, reject) => {
  crypto.scrypt(password.normalize('NFKC'), salt, 32, SCRYPT, (err, key) => (err ? reject(err) : resolve(key)));
});

async function hashPassword(password: string) {
  const salt = crypto.randomBytes(16);
  return `${salt.toString('hex')}:${(await derive(password, salt)).toString('hex')}`;
}

async function verifyPassword(password: string, stored: string) {
  const [salt, key] = stored.split(':').map(part => Buffer.from(part, 'hex'));
  return crypto.timingSafeEqual(await derive(password, salt), key);
}

// Checked when the account does not exist, so that both cases take equally long.
const DUMMY_HASH = `${'0'.repeat(32)}:${'0'.repeat(64)}`;

// No 0/O or 1/I/L: people copy the code by hand.
const LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const newRecoveryCode = () =>
  Array.from({ length: 4 }, () => Array.from({ length: 5 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('')).join('-');
/** The code is random (about 99 bits), so a plain hash is enough. */
const hashRecovery = (code: string) => crypto.createHash('sha256').update(code.toUpperCase().replace(/[^A-Z0-9]/g, '')).digest('hex');

const isDuplicate = (err: any) => err?.code === '23505' || err?.cause?.code === '23505';

/** Returns null when the e-mail or username is taken. */
export async function registerAccount(input: { method: PasswordMethod; identifier: string; name: string; password: string; inviteCode?: unknown }) {
  const { method, identifier } = input;
  const [taken] = await db.select({ id: credentials.userId }).from(credentials).where(eq(credentials.identifier, identifier));
  if (taken) return null;
  const passwordHash = await hashPassword(input.password);
  const recoveryCode = newRecoveryCode();
  try {
    const { user } = await createUserWithInvite(
      { uid: `local:${crypto.randomUUID()}`, name: input.name, email: method === 'email' ? identifier : null },
      input.inviteCode,
      { extra: async (tx, u) => { await tx.insert(credentials).values({ userId: u.id, method, identifier, passwordHash, recoveryHash: hashRecovery(recoveryCode) }); } },
    );
    return { user, recoveryCode };
  } catch (err) {
    if (isDuplicate(err)) return null; // two people chose it at the same moment
    throw err;
  }
}

export async function passwordLogin(identifier: string | null, password: string, ip: string): Promise<{ user: User } | { error: 'WRONG' | 'LOCKED' }> {
  const [row] = identifier
    ? await db.select({ user: users, cred: credentials }).from(credentials)
      .innerJoin(users, eq(credentials.userId, users.id)).where(eq(credentials.identifier, identifier))
    : [];
  const failKey = row ? `login-fail:${row.user.id}:${ip}` : '';
  if (row) {
    if (await rateLimitCount(failKey) >= MAX_FAILED) return { error: 'LOCKED' };
    if (row.cred.lockedUntil && row.cred.lockedUntil > new Date()) {
      const [known] = await db.select({ id: sessions.id }).from(sessions).where(and(eq(sessions.userId, row.user.id), eq(sessions.ip, ip))).limit(1);
      if (!known) return { error: 'LOCKED' };
    }
  }
  const correct = await verifyPassword(password, row?.cred.passwordHash ?? DUMMY_HASH);
  if (!row) return { error: 'WRONG' };
  if (!correct) {
    // Counted in the database, so parallel guesses and several servers share one limit.
    await hitRateLimit(failKey, LOCK_MS);
    const [{ failed }] = await db.update(credentials).set({ failedAttempts: sql`${credentials.failedAttempts} + 1` })
      .where(eq(credentials.userId, row.user.id)).returning({ failed: credentials.failedAttempts });
    if (failed >= MAX_FAILED_ALL) {
      await db.update(credentials).set({ failedAttempts: 0, lockedUntil: new Date(Date.now() + LOCK_MS) }).where(eq(credentials.userId, row.user.id));
    }
    return { error: 'WRONG' };
  }
  if (row.cred.failedAttempts) await db.update(credentials).set({ failedAttempts: 0 }).where(eq(credentials.userId, row.user.id));
  return { user: row.user };
}

/** Sets a new password and replaces the recovery code. The caller ends the other sessions. */
async function replacePassword(userId: number, password: string) {
  const recoveryCode = newRecoveryCode();
  await clearRateLimit(`login-fail:${userId}:`);
  await db.update(credentials)
    .set({ passwordHash: await hashPassword(password), recoveryHash: hashRecovery(recoveryCode), failedAttempts: 0, lockedUntil: null })
    .where(eq(credentials.userId, userId));
  return recoveryCode;
}

/** Null when the account or the code is wrong. */
export async function resetPassword(identifier: string | null, recoveryCode: string, password: string) {
  const [row] = identifier
    ? await db.select({ user: users, cred: credentials }).from(credentials)
      .innerJoin(users, eq(credentials.userId, users.id)).where(eq(credentials.identifier, identifier))
    : [];
  if (!row || !crypto.timingSafeEqual(Buffer.from(hashRecovery(recoveryCode)), Buffer.from(row.cred.recoveryHash))) return null;
  return { user: row.user, recoveryCode: await replacePassword(row.user.id, password) };
}

export async function checkOwnPassword(userId: number, password: string) {
  const [cred] = await db.select().from(credentials).where(eq(credentials.userId, userId));
  return Boolean(cred) && verifyPassword(password, cred.passwordHash);
}

export async function changePassword(userId: number, current: string, password: string) {
  return (await checkOwnPassword(userId, current)) ? replacePassword(userId, password) : null;
}

/** For an admin helping someone who lost theirs. Null when the account has no password. */
export async function renewRecoveryCode(userId: number) {
  const recoveryCode = newRecoveryCode();
  const [updated] = await db.update(credentials).set({ recoveryHash: hashRecovery(recoveryCode) })
    .where(eq(credentials.userId, userId)).returning({ id: credentials.userId });
  return updated ? recoveryCode : null;
}

export async function signInMethod(userId: number) {
  const [cred] = await db.select({ method: credentials.method, identifier: credentials.identifier }).from(credentials).where(eq(credentials.userId, userId));
  return cred ?? null;
}
