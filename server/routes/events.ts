import { Router } from 'express';
import { and, count, eq, ne, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  createEvent, deleteEvent, getEvent, getOrganizerEvents, listEvents, presentEvents, upcoming,
} from '../../src/db/events.ts';
import { recordInteraction } from '../../src/db/interactions.ts';
import { purchaseTickets } from '../../src/db/tickets.ts';
import { events, interactions, places, tickets, users } from '../../src/db/schema.ts';
import { config } from '../config.ts';
import { cache, invalidateEvents } from '../lib/cache.ts';
import { HttpError, route } from '../lib/errors.ts';
import { distanceKm, roundCoord } from '../../src/db/geo.ts';
import {
  eventInput, eventPatch, idParam, interactionInput, locationQuery, requireChanges, ticketInput, type EventPatch,
} from '../lib/validation.ts';
import { assertOwner, currentUser, isAdmin, requireAuth, requireRole } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { z } from 'zod';

export const eventsRouter = Router();
const writeLimiter = createRateLimiter(60);
const purchaseLimiter = createRateLimiter(20);

const LIST_TTL_MS = 15_000;

async function existingEvent(id: number) {
  const event = await getEvent(id);
  if (!event) throw new HttpError(404, 'رویداد یافت نشد.');
  return event;
}

/** Maps validated input to columns. Unknown keys never get here: the schema drops them. */
function toColumns({ location, organizerId: _organizerId, bgIcon, ...rest }: EventPatch) {
  return {
    ...rest,
    ...(bgIcon === undefined ? {} : { bgIcon: bgIcon ?? '' }),
    ...(location ? { address: location.address, lat: location.lat, lng: location.lng } : {}),
  };
}

function assertDates(start: Date | null | undefined, end: Date | null | undefined) {
  if (start && end && end < start) throw new HttpError(400, 'زمان پایان نمی‌تواند پیش از زمان شروع باشد.');
}

eventsRouter.get('/events/recommendations', route(async (req, res) => {
  const query = locationQuery.parse(req.query);
  const lat = query.lat === undefined ? undefined : roundCoord(query.lat);
  const lng = query.lng === undefined ? undefined : roundCoord(query.lng);

  const key = `recommendations_${lat}_${lng}_${req.user?.id ?? 0}`;
  let data = cache.get(key);
  if (!data) {
    const list = await presentEvents(await listEvents({ lat, lng }));
    const prefs = new Set(Array.isArray(req.user?.preferences) ? (req.user.preferences as string[]) : []);
    if (prefs.size) {
      const score = (tags: unknown) => (Array.isArray(tags) ? tags.filter((t) => prefs.has(t)).length : 0);
      list.sort((a, b) => score(b.tags) - score(a.tags));
    }
    data = list;
    cache.set(key, data, LIST_TTL_MS);
  }
  res.json({ data });
}));

eventsRouter.get('/events/nearby', route(async (req, res) => {
  const query = locationQuery.parse(req.query);
  const lat = query.lat === undefined ? undefined : roundCoord(query.lat);
  const lng = query.lng === undefined ? undefined : roundCoord(query.lng);

  const key = `nearby_${lat}_${lng}_${query.radius}_${query.tag ?? ''}`;
  let data = cache.get(key);
  if (!data) {
    data = await presentEvents(await listEvents({ lat, lng, radiusKm: query.radius, tag: query.tag }));
    cache.set(key, data, LIST_TTL_MS);
  }
  res.json({ data });
}));

eventsRouter.get('/events/:id', route(async (req, res) => {
  const event = await existingEvent(idParam(req));
  const canSeeDraft = !!req.user && (req.user.id === event.organizerId || isAdmin(req));
  if (event.status !== 'PUBLISHED' && !canSeeDraft) throw new HttpError(404, 'رویداد یافت نشد.');
  const [data] = await presentEvents([event]);
  res.json({ data });
}));

eventsRouter.get('/events/:id/nearby-places', route(async (req, res) => {
  const event = await existingEvent(idParam(req));
  const published = and(eq(places.status, 'PUBLISHED'), eq(places.city, event.city));

  if (event.lat === null || event.lng === null) {
    const rows = await db.select().from(places).where(published).orderBy(places.id).limit(6);
    return res.json({ data: rows.map((p) => ({ ...p, distance: 0 })) });
  }
  const distance = distanceKm(places.lat, places.lng, event.lat, event.lng);
  const rows = await db.select({ place: places, distance }).from(places)
    .where(and(published, sql`${distance} <= 10`)).orderBy(distance).limit(6);
  res.json({ data: rows.map((r) => ({ ...r.place, distance: r.distance })) });
}));

eventsRouter.get('/events/:id/similar', route(async (req, res) => {
  const event = await existingEvent(idParam(req));
  const candidates = await db.select().from(events)
    .where(and(upcoming(), eq(events.city, event.city), ne(events.id, event.id)))
    .orderBy(events.startTime).limit(200);

  const tags = new Set(Array.isArray(event.tags) ? (event.tags as string[]) : []);
  const scored = candidates.map((e) => {
    const shared = Array.isArray(e.tags) ? e.tags.filter((t) => tags.has(t)).length : 0;
    const sameHub = e.hubId !== null && e.hubId === event.hubId;
    return { event: e, score: shared * 2 + (e.organizerId === event.organizerId ? 3 : 0) + (sameHub ? 2 : 0) };
  });
  scored.sort((a, b) => b.score - a.score);
  res.json({ data: await presentEvents(scored.slice(0, 4).map((s) => s.event)) });
}));

eventsRouter.post('/events', requireRole('ORGANIZER'), writeLimiter, route(async (req, res) => {
  const input = eventInput.parse(req.body);
  assertDates(input.startTime, input.endTime);
  const data = await createEvent({
    ...toColumns(input),
    title: input.title,
    // Only an admin can publish on behalf of another organizer.
    organizerId: (isAdmin(req) && input.organizerId) || currentUser(req).id,
  });
  invalidateEvents();
  res.status(201).json({ data, message: 'رویداد با موفقیت ثبت شد.' });
}));

// Spreadsheet import. Rows are validated one by one, so a bad row does not reject the rest.
eventsRouter.post('/events/batch', requireRole('ORGANIZER'), writeLimiter, route(async (req, res) => {
  const { events: rows } = z.object({ events: z.array(z.unknown()).min(1).max(500) }).parse(req.body);
  const valid = rows.map((row) => eventInput.safeParse(row)).filter((r) => r.success).map((r) => r.data);
  if (valid.length) {
    await db.insert(events).values(valid.map((input) => ({
      ...toColumns(input), title: input.title, organizerId: currentUser(req).id,
    })));
    invalidateEvents();
  }
  res.status(201).json({ data: { total: rows.length, success: valid.length, failed: rows.length - valid.length } });
}));

eventsRouter.put('/events/:id', requireAuth, writeLimiter, route(async (req, res) => {
  const event = await existingEvent(idParam(req));
  assertOwner(req, event.organizerId);

  const input = requireChanges(eventPatch.parse(req.body));
  assertDates(
    input.startTime === undefined ? event.startTime : input.startTime,
    input.endTime === undefined ? event.endTime : input.endTime,
  );
  await db.update(events).set({
    ...toColumns(input),
    organizerId: (isAdmin(req) && input.organizerId) || event.organizerId,
  }).where(eq(events.id, event.id));
  invalidateEvents();
  res.json({ success: true, message: 'رویداد با موفقیت ویرایش شد.' });
}));

eventsRouter.delete('/events/:id', requireAuth, writeLimiter, route(async (req, res) => {
  const event = await existingEvent(idParam(req));
  assertOwner(req, event.organizerId);
  if (!(await deleteEvent(event.id, isAdmin(req)))) {
    throw new HttpError(409, 'برای این رویداد بلیت فروخته شده و قابل حذف نیست. می‌توانید آن را از حالت انتشار خارج کنید.');
  }
  invalidateEvents();
  res.json({ success: true, message: 'رویداد با موفقیت حذف شد.' });
}));

eventsRouter.post('/tickets/buy', requireAuth, purchaseLimiter, route(async (req, res) => {
  const { eventId, plusOne } = ticketInput.parse(req.body);
  const result = await purchaseTickets(currentUser(req).id, eventId, plusOne, config.paymentMode === 'mock');

  if ('error' in result) {
    const { error } = result;
    if (typeof error === 'object') {
      throw new HttpError(409, `ظرفیت این رویداد تکمیل است. ظرفیت باقی‌مانده: ${error.soldOut} بلیت.`);
    }
    throw {
      NOT_FOUND: new HttpError(404, 'رویداد مورد نظر یافت نشد.'),
      NOT_AVAILABLE: new HttpError(409, 'فروش بلیت این رویداد فعال نیست.'),
      EXTERNAL: new HttpError(409, 'بلیت این رویداد فقط از سایت رسمی آن فروخته می‌شود.'),
      PAYMENT_DISABLED: new HttpError(503, 'درگاه پرداخت هنوز راه‌اندازی نشده است.'),
    }[error];
  }
  cache.invalidate('admin_stats', 'leaderboard');
  res.status(201).json({
    message: plusOne ? 'بلیت‌ها با موفقیت خریداری شدند.' : 'بلیت با موفقیت خریداری شد.',
    data: result.tickets[0],
  });
}));

eventsRouter.post('/interactions', requireAuth, route(async (req, res) => {
  const { eventId, type } = interactionInput.parse(req.body);
  const result = await recordInteraction(currentUser(req).id, eventId, type);
  if ('error' in result) {
    throw result.error === 'FULL'
      ? new HttpError(409, 'ظرفیت این رویداد تکمیل شده است.')
      : new HttpError(404, 'رویداد مورد نظر یافت نشد.');
  }
  if (result.pointsAwarded) cache.invalidate('leaderboard');
  res.status(201).json({ success: true, ...result });
}));

eventsRouter.get('/organizer/events', route(async (req, res) => {
  const { userId } = z.object({ userId: z.coerce.number().int().positive() }).parse(req.query);
  const canSeeDrafts = req.user?.id === userId || isAdmin(req);
  res.json({ data: await presentEvents(await getOrganizerEvents(userId, canSeeDrafts)) });
}));

eventsRouter.get('/organizer/events/:id/stats', requireAuth, route(async (req, res) => {
  const event = await existingEvent(idParam(req));
  assertOwner(req, event.organizerId);

  const [[sales], byType] = await Promise.all([
    db.select({ sold: count(), revenue: sql<number>`coalesce(sum(${tickets.amount}), 0)`.mapWith(Number) })
      .from(tickets).where(and(eq(tickets.eventId, event.id), eq(tickets.paymentStatus, 'PAID'))),
    db.select({ type: interactions.type, total: count() })
      .from(interactions).where(eq(interactions.eventId, event.id)).groupBy(interactions.type),
  ]);
  const total = (type: string) => byType.find((r) => r.type === type)?.total ?? 0;
  res.json({
    data: { ticketsSold: sales.sold, revenue: sales.revenue, views: total('VIEW'), saves: total('SAVE'), rsvps: total('RSVP') },
  });
}));

// Who is coming, for the organizer's list and for checking tickets at the door.
eventsRouter.get('/organizer/events/:id/attendees', requireAuth, route(async (req, res) => {
  const event = await existingEvent(idParam(req));
  assertOwner(req, event.organizerId);
  const [sold, going] = await Promise.all([
    db.select({ userId: users.id, name: users.name, code: tickets.paymentId, amount: tickets.amount, createdAt: tickets.createdAt })
      .from(tickets).innerJoin(users, eq(tickets.userId, users.id))
      .where(and(eq(tickets.eventId, event.id), eq(tickets.paymentStatus, 'PAID'))).orderBy(tickets.id),
    db.select({ userId: users.id, name: users.name, createdAt: interactions.createdAt })
      .from(interactions).innerJoin(users, eq(interactions.userId, users.id))
      .where(and(eq(interactions.eventId, event.id), eq(interactions.type, 'RSVP'))).orderBy(interactions.id),
  ]);
  const holders = new Set(sold.map((t) => t.userId));
  res.json({ data: [...sold, ...going.filter((g) => !holders.has(g.userId)).map((g) => ({ ...g, code: null, amount: 0 }))] });
}));
