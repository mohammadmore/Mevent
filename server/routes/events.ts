import { Router, type Request } from 'express';
import { and, count, eq, inArray, ne, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  createEvent, deleteEvent, getEvent, getOrganizerEvents, listEvents, presentEvents, takesPart, upcoming, updateEvent,
} from '../../src/db/events.ts';
import { recordInteraction } from '../../src/db/interactions.ts';
import { isOver } from '../../src/db/capacity.ts';
import { notify } from '../../src/db/notifications.ts';
import { cancelTicket, checkIn, purchaseTickets } from '../../src/db/tickets.ts';
import { events, hubs, interactions, places, tickets, users } from '../../src/db/schema.ts';
import { config } from '../config.ts';
import { audit } from '../lib/audit.ts';
import { cache, invalidateEvents } from '../lib/cache.ts';
import { HttpError, route } from '../lib/errors.ts';
import { latinDigits } from '../../src/lib/identifiers.ts';
import { distanceKm, roundCoord } from '../../src/db/geo.ts';
import {
  checkInInput, eventInput, eventPatch, idParam, interactionInput, locationQuery, requireChanges, searchQuery, ticketInput, type EventPatch,
} from '../lib/validation.ts';
import { assertOwner, currentUser, isAdmin, requireAuth, requireRole } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { z } from 'zod';

export const eventsRouter = Router();
const writeLimiter = createRateLimiter(60);
const purchaseLimiter = createRateLimiter(20);
const interactionLimiter = createRateLimiter(120);
const checkInLimiter = createRateLimiter(120);

const LIST_TTL_MS = 15_000;

async function existingEvent(id: number) {
  const event = await getEvent(id);
  if (!event) throw new HttpError(404, 'رویداد یافت نشد.');
  return event;
}

type Event = Awaited<ReturnType<typeof existingEvent>>;
const isCoOrganizer = (req: Request, event: Event) =>
  !!req.user && Array.isArray(event.coOrganizerIds) && (event.coOrganizerIds as number[]).includes(req.user.id);

/** Co-organizers may edit an event and see its guests. Only the owner may cancel or delete it. */
function assertTeam(req: Request, event: Event): void {
  if (!isCoOrganizer(req, event)) assertOwner(req, event.organizerId);
}

/** An event that the caller may see. A cancelled one stays visible, so that an old link explains itself. */
async function visibleEvent(req: Request, id: number) {
  const event = await existingEvent(id);
  if (event.status !== 'DRAFT') return event;
  const allowed = !!req.user && (req.user.id === event.organizerId || isAdmin(req) || isCoOrganizer(req, event) || await takesPart(req.user.id, id));
  if (!allowed) throw new HttpError(404, 'رویداد یافت نشد.');
  return event;
}

/** The ids inside the JSON lists have no foreign keys, so they are checked here. */
async function assertReferences(input: EventPatch, event?: Event) {
  // What the event already has is left alone: a co-organizer may have lost the role since.
  const added = (ids: (number | null | undefined)[], existing: unknown) =>
    [...new Set(ids)].filter((id): id is number => !!id && !(Array.isArray(existing) && existing.includes(id)));
  const hubIds = added([...(input.hubIds ?? []), input.hubId], [...(event?.hubIds as number[] ?? []), event?.hubId]);
  const team = added(input.coOrganizerIds ?? [], event?.coOrganizerIds);
  const [knownHubs, knownTeam, knownPlace] = await Promise.all([
    hubIds.length ? db.select({ id: hubs.id }).from(hubs).where(inArray(hubs.id, hubIds)) : [],
    team.length ? db.select({ id: users.id }).from(users).where(and(inArray(users.id, team), ne(users.role, 'USER'))) : [],
    input.placeId ? db.select({ id: places.id }).from(places).where(eq(places.id, input.placeId)) : [null],
  ]);
  if (knownHubs.length < hubIds.length) throw new HttpError(400, 'جامعه انتخاب‌شده وجود ندارد.');
  if (knownTeam.length < team.length) throw new HttpError(400, 'همکار انتخاب‌شده برگزارکننده نیست.');
  if (!knownPlace.length) throw new HttpError(400, 'پاتوق انتخاب‌شده وجود ندارد.');
}

/** Maps validated input to columns. Unknown keys never get here: the schema drops them. */
function toColumns({ location, organizerId: _organizerId, bgIcon, ...rest }: EventPatch) {
  return {
    ...rest,
    // `hubIds` is the full list. `hubId` is kept as its first entry.
    ...(rest.hubIds ? { hubId: rest.hubIds[0] ?? null } : {}),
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
    const bare = (tags: unknown) => (Array.isArray(tags) ? tags.map((t) => String(t).replace(/^#/, '')) : []);
    const prefs = new Set(bare(req.user?.preferences));
    if (prefs.size) {
      const score = (tags: unknown) => bare(tags).filter((t) => prefs.has(t)).length;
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

eventsRouter.get('/events/search', route(async (req, res) => {
  const { q } = searchQuery.parse(req.query);
  res.json({ data: await presentEvents(await listEvents({ search: q })) });
}));

eventsRouter.get('/events/:id', route(async (req, res) => {
  const event = await visibleEvent(req, idParam(req));
  const [data] = await presentEvents([event]);
  res.json({ data });
}));

eventsRouter.get('/events/:id/nearby-places', route(async (req, res) => {
  const event = await visibleEvent(req, idParam(req));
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
  const event = await visibleEvent(req, idParam(req));
  const candidates = await db.select().from(events)
    .where(and(upcoming(), eq(events.city, event.city), ne(events.id, event.id)))
    .orderBy(events.startTime).limit(200);

  const bare = (list: unknown) => (Array.isArray(list) ? list.map((t) => String(t).replace(/^#/, '')) : []);
  const tags = new Set(bare(event.tags));
  const scored = candidates.map((e) => {
    const shared = bare(e.tags).filter((t) => tags.has(t)).length;
    const sameHub = e.hubId !== null && e.hubId === event.hubId;
    return { event: e, score: shared * 2 + (e.organizerId === event.organizerId ? 3 : 0) + (sameHub ? 2 : 0) };
  });
  scored.sort((a, b) => b.score - a.score);
  res.json({ data: await presentEvents(scored.slice(0, 4).map((s) => s.event)) });
}));

eventsRouter.post('/events', requireRole('ORGANIZER'), writeLimiter, route(async (req, res) => {
  const input = eventInput.parse(req.body);
  assertDates(input.startTime, input.endTime);
  await assertReferences(input);
  const data = await createEvent({
    ...toColumns(input),
    title: input.title,
    // Only an admin can publish on behalf of another organizer.
    organizerId: (isAdmin(req) && input.organizerId) || currentUser(req).id,
  });
  if (input.coOrganizerIds?.length) {
    await notify(db, input.coOrganizerIds, { eventId: data.id, title: 'همکار یک رویداد شدید', body: `شما به‌عنوان همکار برگزاری «${data.title}» ثبت شدید. از پنل برگزارکننده می‌توانید از آن خارج شوید.` });
  }
  invalidateEvents();
  res.status(201).json({ data, message: 'رویداد با موفقیت ثبت شد.' });
}));

// Spreadsheet import. Rows are validated one by one, so a bad row does not reject the rest.
eventsRouter.post('/events/batch', requireRole('ORGANIZER'), writeLimiter, route(async (req, res) => {
  const { events: rows } = z.object({ events: z.array(z.unknown()).min(1).max(500) }).parse(req.body);
  // A spreadsheet has no columns for these, so they are not checked one by one.
  const rowInput = eventInput.omit({ hubId: true, hubIds: true, placeId: true, coOrganizerIds: true });
  const valid = rows.map((row) => rowInput.safeParse(row)).filter((r) => r.success).map((r) => r.data)
    .filter((e) => !e.startTime || !e.endTime || e.endTime >= e.startTime);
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
  assertTeam(req, event);

  const input = requireChanges(eventPatch.parse(req.body));
  if (event.organizerId !== currentUser(req).id && !isAdmin(req)) {
    delete input.status;
    delete input.coOrganizerIds;
    requireChanges(input);
  }
  assertDates(
    input.startTime === undefined ? event.startTime : input.startTime,
    input.endTime === undefined ? event.endTime : input.endTime,
  );
  await assertReferences(input, event);
  const error = await updateEvent(event.id, {
    ...toColumns(input),
    organizerId: (isAdmin(req) && input.organizerId) || event.organizerId,
  });
  if (error === 'HAS_GUESTS') throw new HttpError(409, 'برای این رویداد رایگان ثبت‌نام شده و نمی‌توان آن را پولی کرد.');
  if (error === 'HAS_REFUNDS') throw new HttpError(409, 'بلیت‌های این رویداد بازپرداخت شده‌اند. رویداد تازه‌ای بسازید.');
  if (error) throw new HttpError(409, `${error.capacity} نفر ثبت‌نام کرده‌اند. ظرفیت نمی‌تواند کمتر از این باشد.`);
  invalidateEvents();
  res.json({ success: true, message: 'رویداد با موفقیت ویرایش شد.' });
}));

// Nobody has to stay a co-organizer of something they did not agree to.
eventsRouter.delete('/events/:id/co-organizers/me', requireAuth, writeLimiter, route(async (req, res) => {
  const event = await existingEvent(idParam(req));
  if (!isCoOrganizer(req, event)) throw new HttpError(404, 'شما همکار این رویداد نیستید.');
  await updateEvent(event.id, { coOrganizerIds: (event.coOrganizerIds as number[]).filter((c) => c !== currentUser(req).id) });
  invalidateEvents();
  res.json({ success: true, message: 'از همکاری در این رویداد خارج شدید.' });
}));

eventsRouter.delete('/events/:id', requireAuth, writeLimiter, route(async (req, res) => {
  const event = await existingEvent(idParam(req));
  assertOwner(req, event.organizerId);
  if (!(await deleteEvent(event.id, isAdmin(req)))) {
    throw new HttpError(409, 'برای این رویداد بلیت فروخته شده و قابل حذف نیست. می‌توانید آن را لغو کنید تا به خریداران خبر داده شود.');
  }
  if (isAdmin(req) && event.organizerId !== currentUser(req).id) await audit(req, 'event.delete', event.id, { title: event.title });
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
      FREE: new HttpError(409, 'این رویداد رایگان است و بلیت نمی‌خواهد. کافی است ثبت‌نام کنید.'),
      PAYMENT_DISABLED: new HttpError(503, 'درگاه پرداخت هنوز راه‌اندازی نشده است.'),
    }[error];
  }
  cache.invalidate('admin_stats', 'leaderboard');
  res.status(201).json({
    message: plusOne ? 'بلیت‌ها با موفقیت خریداری شدند.' : 'بلیت با موفقیت خریداری شد.',
    data: result.tickets[0],
  });
}));

eventsRouter.post('/tickets/:id/cancel', requireAuth, purchaseLimiter, route(async (req, res) => {
  const result = await cancelTicket(currentUser(req).id, idParam(req));
  if ('error' in result) {
    throw {
      NOT_FOUND: new HttpError(404, 'بلیت معتبری با این مشخصات پیدا نشد.'),
      USED: new HttpError(409, 'این بلیت استفاده شده است.'),
      TOO_LATE: new HttpError(409, 'مهلت پس دادن این بلیت گذشته است.'),
      NOT_ALLOWED: new HttpError(409, 'برگزارکننده بلیت این رویداد را غیرقابل لغو اعلام کرده است.'),
    }[result.error];
  }
  cache.invalidate('admin_stats', 'leaderboard');
  res.json({
    data: result,
    message: result.status === 'REFUND_PENDING' ? 'بلیت پس داده شد و مبلغ آن در نوبت بازپرداخت است.' : 'بلیت لغو شد.',
  });
}));

eventsRouter.post('/interactions', requireAuth, interactionLimiter, route(async (req, res) => {
  const { eventId, type } = interactionInput.parse(req.body);
  const result = await recordInteraction(currentUser(req).id, eventId, type);
  if ('error' in result) {
    throw {
      NOT_FOUND: new HttpError(404, 'رویداد مورد نظر یافت نشد.'),
      FULL: new HttpError(409, 'ظرفیت این رویداد تکمیل شده است.'),
      CLOSED: new HttpError(409, 'ثبت‌نام این رویداد بسته است.'),
      NEEDS_TICKET: new HttpError(409, 'برای این رویداد باید بلیت تهیه کنید.'),
      HAS_TICKET: new HttpError(409, 'برای این رویداد بلیت دارید. برای انصراف، بلیت را پس بدهید.'),
    }[result.error];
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
  assertTeam(req, event);

  const [[sales], byType] = await Promise.all([
    db.select({ sold: count(), revenue: sql<number>`coalesce(sum(${tickets.amount}), 0)`.mapWith(Number) })
      .from(tickets).where(and(eq(tickets.eventId, event.id), eq(tickets.paymentStatus, 'PAID'))),
    db.select({ type: interactions.type, total: count() })
      .from(interactions).where(eq(interactions.eventId, event.id)).groupBy(interactions.type),
  ]);
  const total = (type: string) => byType.find((r) => r.type === type)?.total ?? 0;
  res.json({
    data: { currency: event.currency ?? 'IRT', isOver: isOver(event), ticketsSold: sales.sold, revenue: sales.revenue, views: total('VIEW'), saves: total('SAVE'), rsvps: total('RSVP') },
  });
}));

// Who is coming, for the organizer's list and for checking tickets at the door.
eventsRouter.get('/organizer/events/:id/attendees', requireAuth, route(async (req, res) => {
  const event = await existingEvent(idParam(req));
  assertTeam(req, event);
  const [sold, going] = await Promise.all([
    db.select({ userId: users.id, name: users.name, code: tickets.paymentId, amount: tickets.amount, createdAt: tickets.createdAt, checkedInAt: tickets.checkedInAt, ticketId: tickets.id, status: tickets.paymentStatus })
      .from(tickets).innerJoin(users, eq(tickets.userId, users.id))
      .where(and(eq(tickets.eventId, event.id), inArray(tickets.paymentStatus, ['PAID', 'REFUND_PENDING']))).orderBy(tickets.id),
    db.select({ userId: users.id, name: users.name, createdAt: interactions.createdAt })
      .from(interactions).innerJoin(users, eq(interactions.userId, users.id))
      .where(and(eq(interactions.eventId, event.id), eq(interactions.type, 'RSVP'))).orderBy(interactions.id),
  ]);
  const valid = sold.filter((t) => t.status === 'PAID');
  const holders = new Set(valid.map((t) => t.userId));
  res.json({ refunds: sold.filter((t) => t.status === 'REFUND_PENDING'), data: [...valid, ...going.filter((g) => event.cost === 0 && !holders.has(g.userId)).map((g) => ({ ...g, code: null, amount: 0, checkedInAt: null, ticketId: null, status: null }))] });
}));

eventsRouter.post('/organizer/events/:id/check-in', requireAuth, checkInLimiter, route(async (req, res) => {
  const event = await existingEvent(idParam(req));
  assertTeam(req, event);
  const { code } = checkInInput.parse(req.body);
  // Codes made before this version could contain lower-case letters.
  const result = await checkIn(event.id, code) ?? await checkIn(event.id, latinDigits(code).toUpperCase());
  if (!result) throw new HttpError(404, 'این کد برای این رویداد معتبر نیست.');
  res.json({ data: result });
}));

// The money is returned outside the app; this records it and tells the buyer.
eventsRouter.post('/organizer/tickets/:id/refunded', requireAuth, writeLimiter, route(async (req, res) => {
  const [ticket] = await db.select().from(tickets).where(eq(tickets.id, idParam(req)));
  if (!ticket) throw new HttpError(404, 'بلیت یافت نشد.');
  const event = await existingEvent(ticket.eventId);
  assertOwner(req, event.organizerId);
  const [updated] = await db.update(tickets).set({ paymentStatus: 'REFUNDED' })
    .where(and(eq(tickets.id, ticket.id), eq(tickets.paymentStatus, 'REFUND_PENDING'))).returning();
  if (!updated) throw new HttpError(409, 'این بلیت در نوبت بازپرداخت نیست.');
  await notify(db, [ticket.userId], { eventId: event.id, title: 'مبلغ بلیت برگشت داده شد', body: `برگزارکننده اعلام کرد مبلغ بلیت «${event.title}» را برگردانده است.` });
  res.json({ success: true, message: 'بازپرداخت ثبت شد.' });
}));
