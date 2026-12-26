import { and, count, eq, inArray } from 'drizzle-orm';
import { db } from './index.ts';
import { events, interactions } from './schema.ts';
import { awardPoints } from './users.ts';

export type InteractionType = 'SAVE' | 'RSVP' | 'VIEW' | 'SHARE';
type Result = { error: 'NOT_FOUND' | 'FULL' } | { action: string; pointsAwarded: number };

/** Records an interaction. SAVE and RSVP are toggles. */
export async function recordInteraction(userId: number, eventId: number, type: InteractionType): Promise<Result> {
  return db.transaction(async (tx): Promise<Result> => {
    const query = tx.select().from(events).where(eq(events.id, eventId));
    // Toggles read before they write, so they take a lock; views do not need one.
    const [event] = type === 'SAVE' || type === 'RSVP' ? await query.for('update') : await query;
    if (!event) return { error: 'NOT_FOUND' };

    if (type === 'SAVE' || type === 'RSVP') {
      const removed = await tx.delete(interactions).where(and(
        eq(interactions.userId, userId), eq(interactions.eventId, eventId), eq(interactions.type, type),
      )).returning({ id: interactions.id });
      if (removed.length) return { action: type === 'SAVE' ? 'unsaved' : 'unrsvped', pointsAwarded: 0 };
    }

    // Free events have no tickets: the RSVPs are what fills the capacity.
    if (type === 'RSVP' && event.cost === 0) {
      const [{ going }] = await tx.select({ going: count() }).from(interactions)
        .where(and(eq(interactions.eventId, eventId), eq(interactions.type, 'RSVP')));
      if (going >= event.capacity) return { error: 'FULL' };
    }

    await tx.insert(interactions).values({ userId, eventId, type });
    return { action: type.toLowerCase(), pointsAwarded: await awardPoints(tx, userId, eventId, type) };
  });
}

/** Forgets views, shares and saves. RSVPs stay: they are the user's registrations. */
export async function clearInteractionHistory(userId: number) {
  await db.delete(interactions).where(and(
    eq(interactions.userId, userId), inArray(interactions.type, ['VIEW', 'SHARE', 'SAVE']),
  ));
}
