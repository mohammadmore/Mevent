import { and, count, eq, notExists, sql } from 'drizzle-orm';
import type { DbExecutor } from './index.ts';
import { events, interactions, tickets } from './schema.ts';

type EventRow = typeof events.$inferSelect;

/** Whether an event is over: at its end time, or at its start when it has none. */
export const isOver = (event: Pick<EventRow, 'startTime' | 'endTime'>, now = new Date()) => {
  const ends = event.endTime ?? event.startTime;
  return !!ends && ends < now;
};

/**
 * Seats that are taken: the valid tickets and, for a free event, everyone who
 * registered without one. Lock the event row first when a decision depends on it.
 */
export async function seatsTaken(tx: DbExecutor, event: Pick<EventRow, 'id' | 'cost'>): Promise<number> {
  const [{ sold }] = await tx.select({ sold: count() }).from(tickets)
    .where(and(eq(tickets.eventId, event.id), eq(tickets.paymentStatus, 'PAID')));
  if (event.cost > 0) return sold;
  const [{ going }] = await tx.select({ going: count() }).from(interactions).where(and(
    eq(interactions.eventId, event.id), eq(interactions.type, 'RSVP'),
    notExists(tx.select({ one: sql`1` }).from(tickets).where(and(
      eq(tickets.eventId, interactions.eventId), eq(tickets.userId, interactions.userId), eq(tickets.paymentStatus, 'PAID'),
    ))),
  ));
  return sold + going;
}
