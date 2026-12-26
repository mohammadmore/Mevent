import { and, asc, eq, getTableColumns, gt, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { db } from './index.ts';
import { chains, events, interactions, tickets, users } from './schema.ts';
import { distanceKm } from './geo.ts';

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

/** Published events that are undated, or that started within the last 30 days or later. */
const listed = () => {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  return and(eq(events.status, 'PUBLISHED'), or(gt(events.startTime, since), isNull(events.startTime)));
};

/** Published events that have not started yet. */
export const upcoming = () => and(eq(events.status, 'PUBLISHED'), gt(events.startTime, new Date()));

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
  limit?: number;
}

export async function listEvents({ lat, lng, radiusKm, tag, limit = 100 }: ListOptions = {}) {
  const tagFilter = tag ? hasTag(tag) : undefined;

  if (lat === undefined || lng === undefined) {
    return db.select().from(events).where(and(listed(), tagFilter))
      .orderBy(sql`${events.startTime} ASC NULLS LAST`, asc(events.id)).limit(limit);
  }

  const distance = distanceKm(events.lat, events.lng, lat, lng);
  return db
    .select({ ...getTableColumns(events), distance: distance.as('distance') })
    .from(events)
    .where(and(
      listed(),
      tagFilter,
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
  return db.select().from(events).where(inArray(events.id, ids)).orderBy(asc(events.startTime));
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
    eq(events.organizerId, organizerId),
    includeUnpublished ? undefined : eq(events.status, 'PUBLISHED'),
  ));
}

/**
 * Deletes an event with its interactions and tickets, all or nothing.
 * Returns false when paid tickets exist and `force` is not set.
 */
export async function deleteEvent(id: number, force: boolean): Promise<boolean> {
  return db.transaction(async (tx) => {
    // The lock keeps a purchase from landing between the check and the delete.
    await tx.select({ id: events.id }).from(events).where(eq(events.id, id)).for('update');
    if (!force) {
      const [sold] = await tx.select({ id: tickets.id }).from(tickets)
        .where(and(eq(tickets.eventId, id), eq(tickets.paymentStatus, 'PAID'), gt(tickets.amount, 0))).limit(1);
      if (sold) return false;
    }
    await tx.delete(interactions).where(eq(interactions.eventId, id));
    await tx.delete(tickets).where(eq(tickets.eventId, id));
    await tx.delete(events).where(eq(events.id, id));
    return true;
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
