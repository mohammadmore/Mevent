import { and, eq, inArray } from 'drizzle-orm';
import { isOver, seatsTaken } from './capacity.ts';
import { db } from './index.ts';
import { events, interactions, tickets } from './schema.ts';
import { awardPoints, revokePoints } from './users.ts';

export type InteractionType = 'SAVE' | 'RSVP' | 'VIEW' | 'SHARE';
export type InteractionError = 'NOT_FOUND' | 'FULL' | 'CLOSED' | 'NEEDS_TICKET' | 'HAS_TICKET';
type Result = { error: InteractionError } | { action: string; pointsAwarded: number };

/** Records an interaction. SAVE and RSVP are toggles; the others are kept once per user. */
export async function recordInteraction(userId: number, eventId: number, type: InteractionType): Promise<Result> {
  return db.transaction(async (tx): Promise<Result> => {
    const query = tx.select().from(events).where(eq(events.id, eventId));
    // Toggles read before they write, so they take a lock; views do not need one.
    const toggles = type === 'SAVE' || type === 'RSVP';
    const [event] = toggles ? await query.for('update') : await query;
    if (!event) return { error: 'NOT_FOUND' };

    const mine = and(eq(interactions.userId, userId), eq(interactions.eventId, eventId), eq(interactions.type, type));
    if (toggles) {
      if (type === 'RSVP') {
        const [ticket] = await tx.select({ id: tickets.id }).from(tickets)
          .where(and(eq(tickets.userId, userId), eq(tickets.eventId, eventId), eq(tickets.paymentStatus, 'PAID'))).limit(1);
        if (ticket) return { error: 'HAS_TICKET' };
      }
      // Undoing is always possible, also after the event was cancelled or hidden.
      const removed = await tx.delete(interactions).where(mine).returning({ id: interactions.id });
      if (removed.length) {
        if (type === 'RSVP') await revokePoints(tx, userId, eventId, 'RSVP');
        return { action: type === 'SAVE' ? 'unsaved' : 'unrsvped', pointsAwarded: 0 };
      }
    }

    // A draft does not exist for other people.
    if (event.status === 'DRAFT') return { error: 'NOT_FOUND' };
    if (type === 'RSVP') {
      if (event.status !== 'PUBLISHED' || isOver(event)) return { error: 'CLOSED' };
      if (event.cost > 0) return { error: 'NEEDS_TICKET' };
      if (await seatsTaken(tx, event) >= event.capacity) return { error: 'FULL' };
    }

    await tx.insert(interactions).values({ userId, eventId, type }).onConflictDoNothing();
    return { action: type.toLowerCase(), pointsAwarded: await awardPoints(tx, userId, eventId, type) };
  });
}

/** Forgets views, shares and saves. RSVPs stay: they are the user's registrations. */
export async function clearInteractionHistory(userId: number) {
  await db.delete(interactions).where(and(
    eq(interactions.userId, userId), inArray(interactions.type, ['VIEW', 'SHARE', 'SAVE']),
  ));
}
