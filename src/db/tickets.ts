import { randomInt } from 'crypto';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { isOver, seatsTaken } from './capacity.ts';
import { db } from './index.ts';
import { events, interactions, tickets, users } from './schema.ts';
import { awardPoints, revokePoints } from './users.ts';
import { notify } from './notifications.ts';

export type PurchaseError = 'NOT_FOUND' | 'NOT_AVAILABLE' | 'EXTERNAL' | 'FREE' | 'PAYMENT_DISABLED' | { soldOut: number };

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

    if (event.status !== 'PUBLISHED' || isOver(event)) return { error: 'NOT_AVAILABLE' };
    if (event.ticketUrl) return { error: 'EXTERNAL' };
    if (event.cost === 0) return { error: 'FREE' };
    if (!allowPaid) return { error: 'PAYMENT_DISABLED' };

    const prices = ticketPrices(event.cost, plusOne);
    const sold = await seatsTaken(tx, event);
    if (sold + prices.length > event.capacity) return { error: { soldOut: Math.max(0, event.capacity - sold) } };

    const created = await tx.insert(tickets).values(prices.map((amount) => ({
      userId, eventId, amount, paymentStatus: 'PAID', paymentId: ticketCode(),
    }))).returning();

    // A ticket holder is attending.
    await tx.insert(interactions).values({ userId, eventId, type: 'RSVP' }).onConflictDoNothing();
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

/** How long before the start a ticket can still be given back, or null when it cannot. */
export function cancelHours(advancedDetails: unknown): number | null {
  const policy = (advancedDetails as { cancellationPolicy?: { hasFeature?: boolean; option?: string } } | null)?.cancellationPolicy;
  if (!policy?.hasFeature || !policy.option) return 0;
  if (policy.option === 'غیرقابل لغو') return null;
  if (policy.option.includes('۴۸')) return 48;
  return policy.option.includes('۲۴') ? 24 : 0;
}

export type CancelError = 'NOT_FOUND' | 'USED' | 'TOO_LATE' | 'NOT_ALLOWED';

/** The buyer gives a ticket back. Its seat is free again; paid money still has to be returned by the organizer. */
export async function cancelTicket(userId: number, ticketId: number): Promise<{ error: CancelError } | { status: string }> {
  return db.transaction(async (tx) => {
    const [found] = await tx.select({ eventId: tickets.eventId }).from(tickets).where(and(eq(tickets.id, ticketId), eq(tickets.userId, userId)));
    if (!found) return { error: 'NOT_FOUND' as const };
    // The event is locked first, as in a purchase, so the two cannot block each other.
    const [event] = await tx.select().from(events).where(eq(events.id, found.eventId)).for('update');
    const [ticket] = await tx.select().from(tickets).where(eq(tickets.id, ticketId)).for('update');
    if (ticket.paymentStatus !== 'PAID') return { error: 'NOT_FOUND' as const };
    if (ticket.checkedInAt) return { error: 'USED' as const };
    const hours = cancelHours(event.advancedDetails);
    if (hours === null) return { error: 'NOT_ALLOWED' as const };
    if (event.startTime && event.startTime.getTime() - hours * 3_600_000 < Date.now()) return { error: 'TOO_LATE' as const };

    const status = ticket.amount > 0 ? 'REFUND_PENDING' : 'CANCELLED';
    await tx.update(tickets).set({ paymentStatus: status }).where(eq(tickets.id, ticketId));
    const [other] = await tx.select({ id: tickets.id }).from(tickets)
      .where(and(eq(tickets.userId, userId), eq(tickets.eventId, event.id), eq(tickets.paymentStatus, 'PAID'))).limit(1);
    if (!other) {
      await tx.delete(interactions).where(and(eq(interactions.userId, userId), eq(interactions.eventId, event.id), eq(interactions.type, 'RSVP')));
      await revokePoints(tx, userId, event.id, 'RSVP');
    }
    if (status === 'REFUND_PENDING') {
      await notify(tx, [event.organizerId], { eventId: event.id, title: 'درخواست بازپرداخت', body: `یک خریدار بلیت «${event.title}» را پس داد. بعد از برگرداندن مبلغ، آن را در پنل برگزارکننده ثبت کنید.` });
    }
    return { status };
  });
}

/** Marks a ticket as used at the door. The second time, tells when it was used. */
export async function checkIn(eventId: number, code: string) {
  const mine = and(eq(tickets.eventId, eventId), eq(tickets.paymentId, code), eq(tickets.paymentStatus, 'PAID'));
  // One statement decides, so two doors cannot both accept the same code.
  const [used] = await db.update(tickets).set({ checkedInAt: new Date() }).where(and(mine, isNull(tickets.checkedInAt))).returning({ id: tickets.id });
  const [ticket] = await db.select({ name: users.name, checkedInAt: tickets.checkedInAt }).from(tickets)
    .innerJoin(users, eq(tickets.userId, users.id)).where(mine);
  return ticket ? { name: ticket.name, checkedInAt: ticket.checkedInAt, alreadyUsed: !used } : null;
}
