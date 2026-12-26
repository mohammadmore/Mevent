import { randomInt } from 'crypto';
import { and, count, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { events, interactions, tickets } from './schema.ts';
import { awardPoints } from './users.ts';

export type PurchaseError = 'NOT_FOUND' | 'NOT_AVAILABLE' | 'EXTERNAL' | 'PAYMENT_DISABLED' | { soldOut: number };

// No 0/O or 1/I/L: the code is read from a phone and typed at the door.
const CODE_LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const ticketCode = () => Array.from({ length: 10 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join('');

/** The second ticket of a pair is 10% off. */
export const ticketPrices = (cost: number, plusOne: boolean) => (plusOne ? [cost, Math.round(cost * 0.9)] : [cost]);

/**
 * Sells one or two tickets. The event row is locked for the whole transaction,
 * so concurrent buyers are served one at a time and capacity cannot be exceeded.
 */
export async function purchaseTickets(userId: number, eventId: number, plusOne: boolean, allowPaid: boolean) {
  return db.transaction(async (tx): Promise<{ error: PurchaseError } | { tickets: (typeof tickets.$inferSelect)[] }> => {
    const [event] = await tx.select().from(events).where(eq(events.id, eventId)).for('update');
    if (!event) return { error: 'NOT_FOUND' };

    const endsAt = event.endTime ?? event.startTime;
    if (event.status !== 'PUBLISHED' || (endsAt && endsAt < new Date())) return { error: 'NOT_AVAILABLE' };
    if (event.ticketUrl) return { error: 'EXTERNAL' };
    if (event.cost > 0 && !allowPaid) return { error: 'PAYMENT_DISABLED' };

    const prices = ticketPrices(event.cost, plusOne);
    const [{ sold }] = await tx.select({ sold: count() }).from(tickets).where(eq(tickets.eventId, eventId));
    if (sold + prices.length > event.capacity) return { error: { soldOut: Math.max(0, event.capacity - sold) } };

    const created = await tx.insert(tickets).values(prices.map((amount) => ({
      userId, eventId, amount, paymentStatus: 'PAID', paymentId: ticketCode(),
    }))).returning();

    // A ticket holder is attending.
    const [attending] = await tx.select({ id: interactions.id }).from(interactions).where(and(
      eq(interactions.userId, userId), eq(interactions.eventId, eventId), eq(interactions.type, 'RSVP'),
    )).limit(1);
    if (!attending) await tx.insert(interactions).values({ userId, eventId, type: 'RSVP' });
    await awardPoints(tx, userId, eventId, 'RSVP');
    if (plusOne) await awardPoints(tx, userId, eventId, 'BUY_FOR_FRIEND');

    return { tickets: created };
  });
}

export async function getUserTickets(userId: number) {
  return db.select().from(tickets)
    .innerJoin(events, eq(tickets.eventId, events.id))
    .where(eq(tickets.userId, userId))
    .orderBy(desc(tickets.createdAt));
}
