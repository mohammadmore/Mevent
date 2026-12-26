import crypto from 'crypto';
import { and, eq, sql } from 'drizzle-orm';
import { db, DbTransaction } from '../db/index.ts';
import { friendships, inviteRewards, pointTransactions, users } from '../db/schema.ts';
import { changePoints, levelFor } from '../lib/points.ts';
import { invalidateCachePattern } from '../lib/sharedStore.ts';
import { notify } from '../lib/notifications.ts';

// Account creation shared by every sign-in method (SMS code, password, and the test-only
// login), including the referral reward when the new user arrived through an invite link.

export const INVITER_POINTS = 100;
export const INVITEE_POINTS = 50;

type User = typeof users.$inferSelect;

/** A deleted account keeps its row (orders and past events refer to it) under this uid prefix. */
export const DELETED_PREFIX = 'deleted:';
export const notDeleted = () => sql`left(${users.uid}, 8) <> ${DELETED_PREFIX}`;

export function newInviteCode() {
  return crypto.randomBytes(6).toString('base64url').replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase().padEnd(8, 'X');
}

export function selfView(user: User) {
  return { ...user, level: levelFor(user.points) };
}

/**
 * Pays the invite reward to both sides, once per person and once per `key` (a hash of the verified
 * phone number). Accounts without a verified number earn nothing: anyone could make many of them.
 */
export async function grantInviteReward(tx: DbTransaction, user: User, key: string): Promise<User | null> {
  if (!user.referredById) return null;
  const [before] = await tx.select({ id: pointTransactions.id }).from(pointTransactions)
    .where(and(eq(pointTransactions.userId, user.id), eq(pointTransactions.reason, 'INVITE_JOINED'))).limit(1);
  if (before) return null;
  const [inviter] = await tx.select().from(users).where(eq(users.id, user.referredById));
  if (!inviter || inviter.blockedAt || inviter.uid.startsWith(DELETED_PREFIX)) return null;
  const fresh = await tx.insert(inviteRewards).values({ key }).onConflictDoNothing().returning();
  if (!fresh.length) return null;
  await changePoints(tx, inviter.id, INVITER_POINTS, 'INVITE_ACCEPTED', { type: 'USER', id: user.id });
  await changePoints(tx, user.id, INVITEE_POINTS, 'INVITE_JOINED', { type: 'USER', id: inviter.id });
  return inviter;
}

export function announceInviteReward(inviter: User, joinedName: string) {
  invalidateCachePattern('leaderboard');
  notify(inviter.id, {
    type: 'INVITE',
    title: 'دوستتان به می‌ونت پیوست',
    body: `${joinedName} با لینک دعوت شما عضو شد و ${INVITER_POINTS.toLocaleString('fa-IR')} امتیاز گرفتید.`,
    url: '/profile',
  }).catch(() => {});
}

/**
 * Inserts the user unless an account with the same unique key (uid/phone) already exists, in
 * which case that account is returned (`created: false`). An invite code connects the two people;
 * the points need a `rewardKey` (see grantInviteReward). `extra` runs in the same transaction.
 */
export async function createUserWithInvite(
  values: { uid: string; name: string; email?: string | null; phone?: string | null },
  inviteCode?: unknown,
  opts: { conflictTarget?: 'uid' | 'phone'; rewardKey?: string; extra?: (tx: DbTransaction, user: User) => Promise<void> } = {}
): Promise<{ user: User; created: boolean }> {
  const code = typeof inviteCode === 'string' ? inviteCode.trim().toUpperCase() : '';
  const result = await db.transaction(async (tx) => {
    const inserted = await tx.insert(users).values({
      uid: values.uid,
      name: values.name.slice(0, 100),
      email: values.email || null,
      phone: values.phone || null,
      inviteCode: newInviteCode(),
    }).onConflictDoNothing().returning();

    // Lost a race with a parallel sign-in for the same account: return the existing row.
    if (!inserted[0]) {
      const [row] = await tx.select().from(users).where(opts.conflictTarget === 'phone' && values.phone ? eq(users.phone, values.phone) : eq(users.uid, values.uid));
      return { user: row, created: false, inviter: null as User | null };
    }

    let user = inserted[0];
    await opts.extra?.(tx, user);
    let inviter: User | null = null;
    const [invitedBy] = code ? await tx.select({ id: users.id }).from(users).where(eq(users.inviteCode, code)) : [];
    if (invitedBy && invitedBy.id !== user.id) {
      [user] = await tx.update(users).set({ referredById: invitedBy.id }).where(eq(users.id, user.id)).returning();
      // Joining through a friend's link makes you friends.
      await tx.insert(friendships).values({ requesterId: invitedBy.id, addresseeId: user.id, status: 'ACCEPTED', respondedAt: new Date() }).onConflictDoNothing();
      if (opts.rewardKey) {
        inviter = await grantInviteReward(tx, user, opts.rewardKey);
        [user] = await tx.select().from(users).where(eq(users.id, user.id));
      }
    }
    return { user, created: true, inviter };
  });

  if (result.inviter) announceInviteReward(result.inviter, result.user.name);
  return { user: result.user, created: result.created };
}
