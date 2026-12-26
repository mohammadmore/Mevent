import { and, count, desc, eq, inArray, isNull } from 'drizzle-orm';
import { db, type DbExecutor } from './index.ts';
import { interactions, notifications, tickets } from './schema.ts';

export async function notify(tx: DbExecutor, userIds: number[], message: { title: string; body: string; eventId?: number | null }) {
  const unique = [...new Set(userIds)];
  // In parts: one statement can carry only a limited number of values.
  for (let i = 0; i < unique.length; i += 1000) {
    await tx.insert(notifications).values(unique.slice(i, i + 1000).map((userId) => ({ userId, ...message })));
  }
}

/** Everyone who registered for an event or holds a valid ticket. */
export async function participants(tx: DbExecutor, eventId: number): Promise<number[]> {
  const [going, holders] = await Promise.all([
    tx.select({ id: interactions.userId }).from(interactions).where(and(eq(interactions.eventId, eventId), eq(interactions.type, 'RSVP'))),
    tx.select({ id: tickets.userId }).from(tickets).where(and(eq(tickets.eventId, eventId), eq(tickets.paymentStatus, 'PAID'))),
  ]);
  return [...new Set([...going, ...holders].map((r) => r.id))];
}

export async function listNotifications(userId: number) {
  const [items, [{ unread }]] = await Promise.all([
    db.select().from(notifications).where(eq(notifications.userId, userId)).orderBy(desc(notifications.id)).limit(50),
    db.select({ unread: count() }).from(notifications).where(and(eq(notifications.userId, userId), isNull(notifications.readAt))),
  ]);
  return { items, unread };
}

export const markRead = (userId: number, ids: number[]) =>
  db.update(notifications).set({ readAt: new Date() })
    .where(and(eq(notifications.userId, userId), inArray(notifications.id, ids), isNull(notifications.readAt)));
