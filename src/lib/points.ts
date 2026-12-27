import { and, eq, gte, inArray, sql, desc } from 'drizzle-orm';
import { db, DbTransaction } from '../db/index.ts';
import { users, pointTransactions } from '../db/schema.ts';

type Executor = typeof db | DbTransaction;

// How points can be spent: each point is worth this many Toman off a ticket,
// and points may cover at most this share of an order.
export const POINT_VALUE_TOMAN = 10;
export const MAX_POINTS_SHARE = 0.5;

export const LEVELS = [
  { key: 'BRONZE', name: 'برنزی', minPoints: 0 },
  { key: 'SILVER', name: 'نقره‌ای', minPoints: 200 },
  { key: 'GOLD', name: 'طلایی', minPoints: 1000 },
  { key: 'PLATINUM', name: 'پلاتینیوم', minPoints: 5000 },
];

export function levelFor(points: number) {
  let index = 0;
  for (let i = 0; i < LEVELS.length; i++) if (points >= LEVELS[i].minPoints) index = i;
  const current = LEVELS[index];
  const next = LEVELS[index + 1] || null;
  return {
    ...current,
    next: next ? { ...next, pointsNeeded: next.minPoints - points } : null,
    progress: next ? Math.min(1, Math.max(0, points - current.minPoints) / (next.minPoints - current.minPoints)) : 1,
  };
}

/**
 * Changes a user's balance and records why. Negative deltas never push the balance below zero,
 * except when a reward is taken back (`debt`): points spent in the meantime are owed, and what is
 * earned next settles them. The ledger stores the change that was actually applied.
 */
export async function changePoints(
  exec: Executor,
  userId: number,
  delta: number,
  reason: string,
  ref?: { type: string; id: number },
  debt = false
): Promise<number> {
  if (!delta) return 0;
  const [row] = await exec.select({ points: users.points }).from(users).where(eq(users.id, userId)).for('update');
  if (!row) return 0;
  const applied = delta < 0 && !debt ? -Math.min(Math.max(0, row.points), -delta) : delta;
  if (applied === 0) return 0;
  await exec.update(users).set({ points: sql`${users.points} + ${applied}` }).where(eq(users.id, userId));
  await exec.insert(pointTransactions).values({ userId, delta: applied, reason, refType: ref?.type, refId: ref?.id });
  return applied;
}

// Rewards for using the site. They are for the first time only: the ledger decides, not the
// interaction row, so removing and adding something again (or clearing the history) earns nothing.
const removedReasons = (type: string) => (type === 'RSVP' ? ['RSVP_REMOVED', 'RSVP_CANCELLED'] : [`${type}_REMOVED`]);
/** Points one person can earn this way in 24 hours (tickets that were paid for do not count). */
export const DAILY_REWARD_LIMIT = 300;

async function ledgerNet(exec: Executor, userId: number, reasons: string[], refType: string, refId: number) {
  const [row] = await exec.select({ net: sql<number>`coalesce(sum(${pointTransactions.delta}), 0)::int` }).from(pointTransactions)
    .where(and(eq(pointTransactions.userId, userId), inArray(pointTransactions.reason, reasons), eq(pointTransactions.refType, refType), eq(pointTransactions.refId, refId)));
  return Number(row.net);
}

export async function rewardInteraction(exec: Executor, userId: number, type: string, points: number, eventId: number, paid = false): Promise<number> {
  if (points <= 0) return 0;
  await exec.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('update');
  if (await ledgerNet(exec, userId, [type, ...removedReasons(type)], 'EVENT', eventId) > 0) return 0;
  let award = points;
  if (!paid) {
    const [{ today }] = await exec.select({ today: sql<number>`coalesce(sum(${pointTransactions.delta}), 0)::int` }).from(pointTransactions)
      .where(and(eq(pointTransactions.userId, userId), inArray(pointTransactions.reason, ['VIEW', 'SAVE', 'SHARE', 'RSVP']),
        gte(pointTransactions.createdAt, new Date(Date.now() - 86400_000))));
    award = Math.min(points, Math.max(0, DAILY_REWARD_LIMIT - Number(today)));
  }
  return changePoints(exec, userId, award, type, { type: 'EVENT', id: eventId });
}

/** Takes back what was really earned for this interaction (nothing when nothing was). */
export async function revokeInteraction(exec: Executor, userId: number, type: string, eventId: number, reason = `${type}_REMOVED`): Promise<number> {
  const earned = await ledgerNet(exec, userId, [type, ...removedReasons(type)], 'EVENT', eventId);
  return earned > 0 ? changePoints(exec, userId, -earned, reason, { type: 'EVENT', id: eventId }, true) : 0;
}

/** The same for a reward tied to an order (the friend's ticket). */
export async function revokeOrderReward(exec: Executor, userId: number, reason: string, orderId: number): Promise<number> {
  const earned = await ledgerNet(exec, userId, [reason, `${reason}_REMOVED`], 'ORDER', orderId);
  return earned > 0 ? changePoints(exec, userId, -earned, `${reason}_REMOVED`, { type: 'ORDER', id: orderId }, true) : 0;
}

export async function getPointHistory(userId: number, limit = 30) {
  return db.select().from(pointTransactions).where(eq(pointTransactions.userId, userId))
    .orderBy(desc(pointTransactions.createdAt)).limit(limit);
}
