import { and, asc, desc, eq, getTableColumns, gt, inArray, isNotNull, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import { db } from './index.ts';
import { chains, events, hubs, interactions, tickets, users } from './schema.ts';
import { distanceKm } from './geo.ts';
import { containsNormalized, normalizePersianText } from './persian.ts';
import { notify, participants } from './notifications.ts';
import { seatsTaken } from './capacity.ts';

/** The only user columns that may be shown to other people. */
export const publicUserColumns = {
  id: users.id,
  name: users.name,
  city: users.city,
  role: users.role,
  points: users.points,
  website: users.website,
  instagram: users.instagram,
  telegram: users.telegram,
  twitter: users.twitter,
  coverImage: users.coverImage,
  bio: users.bio,
  organizerType: users.organizerType,
  createdAt: users.createdAt,
};

type EventRow = typeof events.$inferSelect;

/** An event without an end time is taken to last three hours. */
const notOver = () => sql`coalesce(${events.endTime}, ${events.startTime} + interval '3 hours') >= now()`;

/** Published events that are undated, on now or still to come. */
const listed = () => and(eq(events.status, 'PUBLISHED'), or(isNull(events.startTime), notOver()));

/** Published events with a date that are on now or still to come. */
export const upcoming = () => and(eq(events.status, 'PUBLISHED'), isNotNull(events.startTime), notOver());

/** Matches a tag with or without its leading '#'. */
const hasTag = (tag: string): SQL => {
  const bare = tag.replace(/^#/, '');
  return or(
    sql`${events.tags} @> ${JSON.stringify([bare])}::jsonb`,
    sql`${events.tags} @> ${JSON.stringify([`#${bare}`])}::jsonb`,
  )!;
};

interface ListOptions {
  lat?: number;
  lng?: number;
  /** Leaves out events that are farther away. Events without coordinates stay. */
  radiusKm?: number;
  tag?: string;
  /** Text to look for in the title, description, address, city and tags. */
  search?: string;
  hubId?: number;
  limit?: number;
}

export async function listEvents({ lat, lng, radiusKm, tag, search, hubId, limit = 200 }: ListOptions = {}) {
  const needle = normalizePersianText(search);
  const filters = and(
    tag ? hasTag(tag) : undefined,
    needle ? or(...[events.title, events.description, events.address, events.city, sql`${events.tags}::text`].map((c) => containsNormalized(c, needle))) : undefined,
    hubId === undefined ? undefined : or(eq(events.hubId, hubId), sql`${events.hubIds} @> ${JSON.stringify([hubId])}::jsonb`),
  );

  if (lat === undefined || lng === undefined) {
    return db.select().from(events).where(and(listed(), filters))
      .orderBy(sql`${events.startTime} ASC NULLS LAST`, asc(events.id)).limit(limit);
  }

  const distance = distanceKm(events.lat, events.lng, lat, lng);
  return db
    .select({ ...getTableColumns(events), distance: distance.as('distance') })
    .from(events)
    .where(and(
      listed(),
      filters,
      radiusKm === undefined ? undefined : or(isNull(events.lat), isNull(events.lng), sql`${distance} <= ${radiusKm}`),
    ))
    .orderBy(sql`distance ASC NULLS LAST`, asc(events.id))
    .limit(limit);
}

/** Adds the nested `location` and public `organizer` that the client expects. */
export async function presentEvents<T extends EventRow>(rows: T[]) {
  const organizerIds = [...new Set(rows.map((e) => e.organizerId))];
  const organizers = organizerIds.length
    ? await db.select(publicUserColumns).from(users).where(inArray(users.id, organizerIds))
    : [];
  const byId = new Map(organizers.map((o) => [o.id, o]));
  return rows.map((e) => ({
    ...e,
    location: { address: e.address, lat: e.lat, lng: e.lng },
    organizer: byId.get(e.organizerId) ?? null,
  }));
}

export async function getEvent(id: number): Promise<EventRow | undefined> {
  const [event] = await db.select().from(events).where(eq(events.id, id)).limit(1);
  return event;
}

export async function getInteractedEvents(userId: number, type: 'SAVE' | 'RSVP') {
  const ids = db.select({ id: interactions.eventId }).from(interactions)
    .where(and(eq(interactions.userId, userId), eq(interactions.type, type)));
  return db.select().from(events)
    // A draft was withdrawn. Someone who registered still sees it; for a bookmark it is gone.
    .where(and(inArray(events.id, ids), type === 'SAVE' ? ne(events.status, 'DRAFT') : undefined)).orderBy(asc(events.startTime));
}

export async function createEvent(data: typeof events.$inferInsert) {
  const [created] = await db.insert(events).values(data).returning();
  return created;
}

/** Inserts a crawled event unless the same one was imported before. */
export async function createCrawledEvent(data: typeof events.$inferInsert) {
  const [duplicate] = await db.select({ id: events.id }).from(events).where(and(
    eq(events.source, 'CRAWLER'),
    eq(events.title, data.title),
    data.startTime ? eq(events.startTime, data.startTime) : isNull(events.startTime),
  )).limit(1);
  return duplicate ? null : createEvent({ ...data, source: 'CRAWLER' });
}

export async function getOrganizerEvents(organizerId: number, includeUnpublished: boolean) {
  return db.select().from(events).where(and(
    or(eq(events.organizerId, organizerId), sql`${events.coOrganizerIds} @> ${JSON.stringify([organizerId])}::jsonb`),
    includeUnpublished ? undefined : eq(events.status, 'PUBLISHED'),
  )).orderBy(sql`${events.startTime} DESC NULLS FIRST`, desc(events.id)).limit(500);
}

/** Whether a user registered for an event or has ever held a ticket for it. */
export async function takesPart(userId: number, eventId: number): Promise<boolean> {
  const { rows } = await db.execute(sql`
    SELECT 1 FROM interactions WHERE user_id = ${userId} AND event_id = ${eventId} AND type = 'RSVP'
    UNION ALL SELECT 1 FROM tickets WHERE user_id = ${userId} AND event_id = ${eventId} LIMIT 1`);
  return rows.length > 0;
}

export type UpdateError = { capacity: number } | 'HAS_GUESTS' | 'HAS_REFUNDS';

/** Saves changes to an event and tells the people who are coming about the ones that matter to them. */
export async function updateEvent(id: number, changes: Partial<typeof events.$inferInsert>): Promise<UpdateError | null> {
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(events).where(eq(events.id, id)).for('update');
    const taken = await seatsTaken(tx, before);
    if (changes.capacity !== undefined && changes.capacity < before.capacity && changes.capacity < taken) return { capacity: taken };
    // People who registered for free have no ticket, and would lose their seats.
    if (before.cost === 0 && changes.cost && taken > 0) return 'HAS_GUESTS';
    if (before.status === 'CANCELLED' && changes.status && changes.status !== 'CANCELLED') {
      const [refund] = await tx.select({ id: tickets.id }).from(tickets)
        .where(and(eq(tickets.eventId, id), inArray(tickets.paymentStatus, ['REFUND_PENDING', 'REFUNDED']))).limit(1);
      if (refund) return 'HAS_REFUNDS';
    }

    const [after] = await tx.update(events).set(changes).where(eq(events.id, id)).returning();
    const guests = await participants(tx, id);
    const added = (after.coOrganizerIds as number[] ?? []).filter((c) => !(before.coOrganizerIds as number[] ?? []).includes(c));
    if (added.length) {
      await notify(tx, added, { eventId: id, title: 'همکار یک رویداد شدید', body: `شما به‌عنوان همکار برگزاری «${after.title}» ثبت شدید. از پنل برگزارکننده می‌توانید از آن خارج شوید.` });
    }

    if (after.status === 'CANCELLED' && before.status !== 'CANCELLED') {
      const returned = await tx.update(tickets)
        .set({ paymentStatus: sql`CASE WHEN ${tickets.amount} > 0 THEN 'REFUND_PENDING' ELSE 'CANCELLED' END` })
        .where(and(eq(tickets.eventId, id), eq(tickets.paymentStatus, 'PAID'))).returning({ userId: tickets.userId, amount: tickets.amount });
      const owed = new Set(returned.filter((t) => t.amount > 0).map((t) => t.userId));
      await notify(tx, guests.filter((g) => !owed.has(g)), { eventId: id, title: 'رویداد لغو شد', body: `«${after.title}» لغو شد.` });
      await notify(tx, [...owed], { eventId: id, title: 'رویداد لغو شد', body: `«${after.title}» لغو شد و مبلغ بلیت شما در نوبت بازپرداخت است.` });
    } else if (after.status === 'PUBLISHED') {
      const time = (d: Date | null) => d?.getTime() ?? null;
      const changed = [
        ...(time(before.startTime) !== time(after.startTime) || time(before.endTime) !== time(after.endTime) ? ['زمان'] : []),
        ...((before.address ?? '') !== (after.address ?? '') ? ['مکان'] : []),
      ];
      if (changed.length) await notify(tx, guests, { eventId: id, title: 'رویداد تغییر کرد', body: `${changed.join(' و ')} «${after.title}» تغییر کرد. جزئیات تازه را ببینید.` });
    }
    return null;
  });
}

/**
 * Deletes an event with its interactions and tickets, all or nothing.
 * Returns false when paid tickets exist and `force` is not set.
 */
export async function deleteEvent(id: number, force: boolean): Promise<boolean> {
  return db.transaction(async (tx) => {
    // The lock keeps a purchase from landing between the check and the delete.
    const [event] = await tx.select().from(events).where(eq(events.id, id)).for('update');
    if (!force) {
      const [sold] = await tx.select({ id: tickets.id }).from(tickets)
        .where(and(eq(tickets.eventId, id), ne(tickets.paymentStatus, 'CANCELLED'), gt(tickets.amount, 0))).limit(1);
      if (sold) return false;
    }
    if (event?.status === 'PUBLISHED' && (!event.startTime || event.startTime > new Date())) {
      await notify(tx, await participants(tx, id), { title: 'رویداد حذف شد', body: `«${event.title}» حذف شد و برگزار نمی‌شود.` });
    }
    await tx.delete(interactions).where(eq(interactions.eventId, id));
    await tx.delete(tickets).where(eq(tickets.eventId, id));
    await tx.delete(events).where(eq(events.id, id));
    return true;
  });
}

/** Drops a community from every event that names it. */
export async function deleteHub(id: number) {
  await db.transaction(async (tx) => {
    await tx.update(events).set({ hubId: null }).where(eq(events.hubId, id));
    await tx.update(events).set({
      hubIds: sql`(SELECT coalesce(jsonb_agg(h), '[]'::jsonb) FROM jsonb_array_elements(${events.hubIds}) h WHERE h <> to_jsonb(${id}::int))`,
    }).where(sql`${events.hubIds} @> ${JSON.stringify([id])}::jsonb`);
    await tx.delete(hubs).where(eq(hubs.id, id));
  });
}

/** Makes `eventIds` the exact set of events in a chain. Only the chain owner's events can join. */
export async function setChainEvents(chain: typeof chains.$inferSelect, eventIds: number[]) {
  await db.transaction(async (tx) => {
    await tx.update(events).set({ chainId: null }).where(eq(events.chainId, chain.id));
    if (eventIds.length) {
      await tx.update(events).set({ chainId: chain.id })
        .where(and(inArray(events.id, eventIds), eq(events.organizerId, chain.organizerId)));
    }
  });
}
