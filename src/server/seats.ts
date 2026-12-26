import { sql } from 'drizzle-orm';
import { db, DbTransaction } from '../db/index.ts';

type Executor = typeof db | DbTransaction;

/**
 * Seats taken for an event: issued tickets, plus tickets held by checkouts that are
 * still waiting for payment (their hold expires with the order).
 */
export async function ticketSeatsTaken(exec: Executor, eventId: number): Promise<number> {
  const result: any = await exec.execute(sql`
    SELECT count(*)::int AS taken
    FROM tickets t
    LEFT JOIN orders o ON o.id = t.order_id
    WHERE t.event_id = ${eventId}
      AND (t.status IN ('ACTIVE', 'USED') OR (t.status = 'PENDING_PAYMENT' AND o.expires_at > now()))
  `);
  return Number(result.rows?.[0]?.taken || 0);
}

/**
 * People coming without a ticket. A free event has no tickets, but one that used to be paid keeps
 * the tickets it sold (and the other way round), so both are always counted.
 */
export async function rsvpSeats(exec: Executor, eventId: number): Promise<number> {
  const result: any = await exec.execute(sql`
    SELECT count(*)::int AS n FROM interactions i
    WHERE i.event_id = ${eventId} AND i.type = 'RSVP' AND NOT EXISTS (
      SELECT 1 FROM tickets t LEFT JOIN orders o ON o.id = t.order_id
      WHERE t.event_id = i.event_id AND t.user_id = i.user_id
        AND (t.status IN ('ACTIVE', 'USED') OR (t.status = 'PENDING_PAYMENT' AND o.expires_at > now())))
  `);
  return Number(result.rows?.[0]?.n || 0);
}

/** Seats held for people with a live waiting-list offer (except `exceptUserId`'s own hold). */
export async function offeredSeats(exec: Executor, eventId: number, exceptUserId?: number): Promise<number> {
  const result: any = await exec.execute(sql`
    SELECT coalesce(sum(quantity), 0)::int AS held FROM waitlist_entries
    WHERE event_id = ${eventId} AND status = 'OFFERED' AND offer_expires_at > now()
      AND user_id <> ${exceptUserId ?? 0}
  `);
  return Number(result.rows?.[0]?.held || 0);
}

/**
 * Seats nobody else can take: tickets/RSVPs plus seats held for waiting-list offers. Pass the
 * user who is about to buy so their own offer counts as available to them.
 */
export async function seatsTaken(exec: Executor, event: { id: number }, forUserId?: number) {
  const used = await ticketSeatsTaken(exec, event.id) + await rsvpSeats(exec, event.id);
  return used + await offeredSeats(exec, event.id, forUserId);
}

/** Everyone who counts on an event: ticket holders (unpaid holds too) and people who said they come. */
export async function attendeeIds(exec: Executor, eventId: number): Promise<number[]> {
  const result: any = await exec.execute(sql`
    SELECT user_id FROM tickets WHERE event_id = ${eventId} AND status IN ('ACTIVE', 'USED', 'PENDING_PAYMENT')
    UNION SELECT user_id FROM interactions WHERE event_id = ${eventId} AND type = 'RSVP'
  `);
  return result.rows.map((r: any) => Number(r.user_id));
}
