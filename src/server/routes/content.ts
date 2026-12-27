import { Express, Response } from 'express';
import crypto from 'crypto';
import { eq, and, inArray, sql, desc, or } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { users, events, interactions, tickets, orders, places, chains, vibes, flows, hubs, hubMembers, reports, companionPosts } from '../../db/schema.ts';
import { createEvent } from '../../db/events.ts';
import { AuthRequest, requireAuth, requireRole, requireAdmin, isAdmin } from '../../middleware/auth.ts';
import { asyncRoute, limiters } from '../infra.ts';
import {
  upload, ALLOWED_IMAGE_TYPES, normalizePlace, normalizeTaggedItem, normalizeVibe, normalizeFlow,
  buildPlacePayload, buildEventPayload, buildVibePayload, buildFlowPayload, saveChain, eventUrl, checkEvent, idField, InputError, normalizePersianText, haversineKm, parseJsonArray
} from '../helpers.ts';
import { saveUpload } from '../../lib/storage.ts';
import { recordUpload, uploadRefusal } from '../uploads.ts';
import { attendeeIds, seatsTaken } from '../seats.ts';
import { isEventOver } from '../../lib/time.ts';
import { stripImageMetadata } from '../../lib/imageMetadata.ts';
import { canRunEvent, checkTeam, ownsEvent } from '../eventAccess.ts';
import { audit } from '../audit.ts';
import { invalidateCachePattern } from '../../lib/sharedStore.ts';
import { notify } from '../../lib/notifications.ts';
import { assertCanSellPaid } from './kyc.ts';
import { nudgeWaitlist } from '../waitlist.ts';

export function invalidateEventCaches() {
  invalidateCachePattern('events_list');
  invalidateCachePattern('admin_stats');
  invalidateCachePattern('trip_cities'); // the trip planner's destinations follow new events and places at once
  invalidateCachePattern('quick_suggestions');
}

/** Content from non-admins waits in the moderation queue unless it is saved as a draft. */
function moderatedStatus(req: AuthRequest, requested: string | undefined) {
  if (isAdmin(req)) return requested || 'PUBLISHED';
  return requested === 'DRAFT' ? 'DRAFT' : 'PENDING';
}

export async function notifyAdmins(title: string, body: string, url = '/admin') {
  const admins = await db.select({ id: users.id }).from(users).where(eq(users.role, 'ADMIN'));
  for (const a of admins) notify(a.id, { type: 'MODERATION', title, body, url }).catch(() => {});
}

interface ModerationItem {
  type: string; id: number; title: string; description: string | null; createdById: number | null; createdAt: Date | null; city: string;
  address?: string | null; lat?: number | null; lng?: number | null; images: (string | null)[]; tags: string[]; hours?: string | null;
  from?: Date | null; to?: Date | null; events?: { id: number; title: string }[];
}

const MODERATED_TABLES = { PLACE: places, VIBE: vibes, FLOW: flows, CHAIN: chains, HUB: hubs } as const;
type ModeratedType = keyof typeof MODERATED_TABLES;

// Report target -> table holding a `status` column that moderation can change.
const REPORTABLE = { EVENT: events, PLACE: places, VIBE: vibes, FLOW: flows, CHAIN: chains, HUB: hubs } as const;
type ReportableType = keyof typeof REPORTABLE;
const AUTO_HIDE_REPORTS = 5;

/**
 * Reports from people who are likely real: not blocked, an account of at least three days with a
 * verified mobile number, or one that has been around for a month. Anyone can make five accounts in
 * a minute; those reach the admins but do not take anything down by themselves.
 */
async function trustedReports(type: string, id: number) {
  const [{ n }] = await db.select({ n: sql<number>`count(DISTINCT ${reports.reporterId})::int` }).from(reports)
    .innerJoin(users, eq(reports.reporterId, users.id))
    .where(and(eq(reports.targetType, type), eq(reports.targetId, id), eq(reports.status, 'OPEN'), sql`${users.blockedAt} IS NULL`,
      or(sql`${users.phone} IS NOT NULL AND ${users.createdAt} < now() - interval '3 days'`, sql`${users.createdAt} < now() - interval '30 days'`)));
  return Number(n);
}

async function notifyHidden(type: ReportableType, id: number, reason: string) {
  const ownerId = await ownerOf(type, id);
  if (!ownerId) return;
  await notify(ownerId, {
    type: 'MODERATION',
    title: (type as string) === 'USER' ? 'درخواست‌های همراهی شما به دلیل گزارش تخلف بسته شد' : 'محتوای شما به دلیل گزارش تخلف پنهان شد',
    body: `دلیل: ${reason}. برای پیگیری با پشتیبانی تماس بگیرید.`,
    url: type === 'EVENT' ? eventUrl(id) : undefined,
  });
}

async function ownerOf(type: ReportableType, id: number): Promise<number | null> {
  if ((type as string) === 'USER') return id;
  if (type === 'EVENT') return (await db.select({ o: events.organizerId }).from(events).where(eq(events.id, id)))[0]?.o ?? null;
  if (type === 'CHAIN') return (await db.select({ o: chains.organizerId }).from(chains).where(eq(chains.id, id)))[0]?.o ?? null;
  if (type === 'HUB') return (await db.select({ o: hubs.ownerId }).from(hubs).where(eq(hubs.id, id)))[0]?.o ?? null;
  const table: any = REPORTABLE[type];
  return (await db.select({ o: table.createdById }).from(table).where(eq(table.id, id)))[0]?.o ?? null;
}

/** People who are coming hear when an event disappears from the site, and when it is back. */
function tellVisibility(event: { id: number; title: string }, hidden: boolean, ids: number[]) {
  for (const id of ids) {
    notify(id, {
      type: 'EVENT_CHANGE', title: hidden ? `«${event.title}» فعلاً از سایت برداشته شد` : `«${event.title}» دوباره روی سایت است`,
      body: hidden ? 'این رویداد در حال بررسی است. بلیت یا ثبت‌نام شما باطل نشده و نتیجه را خبر می‌دهیم؛ پیش از رفتن از برگزار شدنش مطمئن شوید.' : 'بررسی تمام شد و رویداد سر جایش است.',
      url: hidden ? '/tickets' : eventUrl(event.id),
    }).catch(() => {});
  }
}

async function setTargetStatus(type: ReportableType, id: number, status: string) {
  // A reported person: hiding takes their "looking for company" posts down.
  if ((type as string) === 'USER') {
    if (status === 'HIDDEN') await db.update(companionPosts).set({ status: 'CLOSED' }).where(eq(companionPosts.userId, id));
    return;
  }
  const table: any = REPORTABLE[type];
  // Only what the public can see is hidden, and only what was hidden comes back, as it was: a draft
  // stays a draft and a cancelled event stays cancelled.
  const [event] = type === 'EVENT' ? await db.select().from(events).where(eq(events.id, id)) : [];
  if (event && !event.cancelledAt && !isEventOver(event) && event.status === (status === 'HIDDEN' ? 'PUBLISHED' : 'HIDDEN')) {
    tellVisibility(event, status === 'HIDDEN', await attendeeIds(db, id));
  }
  if (status === 'HIDDEN') {
    await db.update(table).set({ status }).where(and(eq(table.id, id), inArray(table.status, ['PUBLISHED', 'CANCELLED'])));
  } else if (type === 'EVENT') {
    await db.update(events).set({ status: sql`CASE WHEN ${events.cancelledAt} IS NULL THEN 'PUBLISHED' ELSE 'CANCELLED' END` }).where(and(eq(events.id, id), eq(events.status, 'HIDDEN')));
  } else {
    await db.update(table).set({ status }).where(and(eq(table.id, id), eq(table.status, 'HIDDEN')));
  }
}

export function registerContentRoutes(app: Express) {
  app.post('/api/upload', limiters.upload, requireAuth, (req: AuthRequest, res) => {
    upload.single('file')(req, res, async (err: any) => {
      if (err) {
        const message = err.code === 'LIMIT_FILE_SIZE' ? 'حجم فایل نباید بیشتر از ۵ مگابایت باشد' : 'آپلود فایل با خطا مواجه شد';
        return res.status(400).json({ error: message });
      }
      if (!req.file) {
        return res.status(400).json({ error: 'فایلی آپلود نشده یا فرمت آن مجاز نیست (فقط JPG، PNG، WEBP و GIF)' });
      }
      try {
        // Phone photos carry the place and time they were taken; none of that is published.
        const clean = stripImageMetadata(req.file.buffer, req.file.mimetype);
        if (!clean) return res.status(400).json({ error: 'این فایل تصویر سالمی نیست.' });
        const refusal = await uploadRefusal(req.dbUser!, clean.length);
        if (refusal) return res.status(429).json({ error: refusal });
        const name = crypto.randomUUID() + ALLOWED_IMAGE_TYPES[req.file.mimetype];
        await saveUpload(name, clean, req.file.mimetype);
        await recordUpload(name, req.dbUser!.id, clean.length);
        res.json({ url: `/uploads/${name}` });
      } catch (e) {
        console.error('upload failed:', e);
        res.status(500).json({ error: 'ذخیره فایل با خطا مواجه شد' });
      }
    });
  });

  // ---------------- Events ----------------
  app.post('/api/events', limiters.contentWrite, requireRole('ORGANIZER', 'ADMIN'), asyncRoute(async (req: AuthRequest, res) => {
    const payload = buildEventPayload(req.body, false);
    if (!payload.title) return res.status(400).json({ error: 'عنوان رویداد الزامی است' });
    if (payload.status === 'PUBLISHED' && isEventOver(payload)) return res.status(400).json({ error: 'زمان این رویداد گذشته است. تاریخ را درست کنید یا آن را پیش‌نویس ذخیره کنید.' });
    await checkEvent({ currency: 'IRT', cost: 0, ...payload }, payload);
    await checkHubs(req, payload, []);
    if (!assertCanSellPaid(req, payload.cost, res)) return;
    // The organizer is the signed-in user; only admins may create events on behalf of someone else.
    let organizerId = req.dbUser!.id;
    if (isAdmin(req) && req.body.organizerId) {
      organizerId = idField(req.body.organizerId, 'برگزارکننده') ?? organizerId;
      const [owner] = await db.select({ id: users.id }).from(users).where(eq(users.id, organizerId));
      if (!owner) return res.status(400).json({ error: 'برگزارکننده انتخاب‌شده وجود ندارد.' });
    }
    const team = await checkTeam(payload.coOrganizerIds || [], organizerId, []);
    if (!team) return res.status(400).json({ error: NOT_ORGANIZER });
    const newEvent = await createEvent({
      city: req.dbUser!.city || 'تهران', currency: 'IRT', capacity: 100, cost: 0, tags: [], hubIds: [],
      galleryUrls: [], advancedDetails: {}, bgIcon: '',
      ...payload,
      coOrganizerIds: team,
      organizerId,
      source: 'UGC',
    });
    welcomeTeam(newEvent.id, newEvent.title, team);
    invalidateEventCaches();
    res.status(201).json({ data: newEvent, message: 'رویداد با موفقیت ثبت شد.' });
  }));

  /** An event appears in a group only when someone of that group puts it there. */
  async function checkHubs(req: AuthRequest, changed: any, before: (number | null)[]) {
    if (isAdmin(req)) return;
    const added = [...new Set([...(changed.hubIds || []), changed.hubId])].filter((id): id is number => typeof id === 'number' && !before.includes(id));
    if (!added.length) return;
    const mine = await db.select({ id: hubs.id }).from(hubs).leftJoin(hubMembers, and(eq(hubMembers.hubId, hubs.id), eq(hubMembers.userId, req.dbUser!.id)))
      .where(and(inArray(hubs.id, added), or(eq(hubs.ownerId, req.dbUser!.id), sql`${hubMembers.userId} IS NOT NULL`)));
    if (mine.length < added.length) throw new InputError('رویداد را فقط در اکیپ‌هایی می‌توانید بگذارید که عضو آن‌ها هستید.');
  }

  const NOT_ORGANIZER = 'همکار رویداد باید حساب برگزارکننده داشته باشد.';

  /** Tells new co-organizers which event they can now run. */
  function welcomeTeam(eventId: number, title: string, ids: number[]) {
    for (const id of ids) {
      notify(id, {
        type: 'EVENT_CHANGE', title: 'همکار یک رویداد شدید',
        body: `«${title}» به پنل برگزارکننده شما اضافه شد: ویرایش اطلاعات، آمار، فهرست شرکت‌کنندگان و ثبت ورود.`,
        url: '/organizer', dedupeKey: `event-team:${eventId}:${id}`,
      }).catch(() => {});
    }
  }

  /** People who are coming hear about a new place or name; other edits are not worth a message. */
  function tellAttendees(before: typeof events.$inferSelect, after: typeof events.$inferSelect, ids: number[]) {
    const same = (a: string | null, b: string | null) => normalizePersianText(a).replace(/[\s\u200c،,.-]+/g, '') === normalizePersianText(b).replace(/[\s\u200c،,.-]+/g, '');
    const moved = !same(before.city, after.city) || !same(before.address, after.address)
      || (before.lat != null && after.lat != null && before.lng != null && after.lng != null && haversineKm(before.lat, before.lng, after.lat, after.lng) > 0.2);
    const renamed = !same(before.title, after.title);
    // People who signed up while it was free keep their place.
    if (!(before.cost > 0) && after.cost > 0) {
      for (const id of ids) {
        notify(id, {
          type: 'EVENT_CHANGE', title: `«${after.title}» پولی شد`,
          body: 'ثبت‌نام شما سر جایش است و لازم نیست بلیت بخرید. اگر نمی‌آیید، ثبت‌نامتان را لغو کنید تا جا به دیگری برسد.',
          url: eventUrl(after.id), dedupeKey: `event-now-paid:${after.id}:${id}:${after.cost}`,
        }).catch(() => {});
      }
    }
    if (!moved && !renamed) return;
    const where = [after.city, after.address].filter(Boolean).join('، ');
    for (const id of ids) {
      notify(id, {
        type: 'EVENT_CHANGE',
        title: moved ? `مکان «${after.title}» تغییر کرد` : `نام «${before.title}» تغییر کرد`,
        body: [renamed && moved ? `نام پیشین: ${before.title}.` : renamed ? `نام جدید: ${after.title}.` : '', moved ? `مکان جدید: ${where}.` : ''].filter(Boolean).join(' '),
        url: eventUrl(after.id),
      }).catch(() => {});
    }
  }

  /** Editing is open to the team; everything else about an event is for its organizer (or an admin). */
  async function loadEvent(req: AuthRequest, res: Response, allowed: typeof canRunEvent) {
    const eventId = parseInt(req.params.id, 10);
    const [event] = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
    if (!event) {
      res.status(404).json({ error: 'رویداد مورد نظر یافت نشد.' });
      return null;
    }
    if (!allowed(req, event)) {
      res.status(403).json({ error: 'شما اجازه ویرایش این رویداد را ندارید.' });
      return null;
    }
    return event;
  }

  app.put('/api/events/:id', limiters.contentWrite, requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const event = await loadEvent(req, res, canRunEvent);
    if (!event) return;
    // An event hidden by moderation stays hidden until an admin restores it.
    if (event.status === 'HIDDEN' && !isAdmin(req) && req.body.status !== undefined) delete req.body.status;
    // A cancelled event has been refunded: it cannot be published again (create a new event instead).
    if (event.status === 'CANCELLED') {
      if (req.body.status !== undefined && req.body.status !== 'CANCELLED') return res.status(400).json({ error: 'رویداد لغوشده دوباره منتشر نمی‌شود؛ رویداد جدیدی بسازید.' });
      delete req.body.status;
    }
    const updatedData = buildEventPayload(req.body, true);
    // The edit form sends everything it shows; only real changes are looked at below.
    for (const key of ['startTime', 'endTime'] as const) {
      if (updatedData[key] !== undefined && (updatedData[key]?.getTime() ?? null) === (event[key]?.getTime() ?? null)) delete updatedData[key];
    }
    let newTeam: number[] = [];
    if (updatedData.coOrganizerIds !== undefined) {
      const before = Array.isArray(event.coOrganizerIds) ? event.coOrganizerIds as number[] : [];
      const team = await checkTeam(updatedData.coOrganizerIds, event.organizerId, before);
      if (!team) return res.status(400).json({ error: NOT_ORGANIZER });
      updatedData.coOrganizerIds = team;
      newTeam = team.filter(id => !before.includes(id));
      if (!newTeam.length && team.length === before.length) delete updatedData.coOrganizerIds;
    }
    if (!ownsEvent(req, event)) {
      // The edit form sends every field; only a real change to these is refused.
      const reserved = ['cost', 'currency', 'ticketUrl', 'status'] as const;
      for (const key of reserved) if (updatedData[key] === event[key]) delete updatedData[key];
      if ([...reserved, 'coOrganizerIds'].some(key => updatedData[key] !== undefined)) {
        return res.status(403).json({ error: 'قیمت، وضعیت انتشار و همکاران را فقط برگزارکننده اصلی تغییر می‌دهد.' });
      }
    }
    const merged = { ...event, ...updatedData };
    await checkEvent(merged, Object.fromEntries(Object.entries(updatedData).filter(([key, value]) => value !== (event as any)[key])));
    await checkHubs(req, updatedData, [event.hubId, ...parseJsonArray(event.hubIds)]);
    // Tickets, refunds and totals are recorded in the event's currency: it is fixed by the first order.
    if (updatedData.currency !== undefined && updatedData.currency !== (event.currency || 'IRT')) {
      const [sold] = await db.select({ id: orders.id }).from(orders).where(eq(orders.eventId, event.id)).limit(1);
      if (sold) return res.status(409).json({ error: 'برای این رویداد خرید ثبت شده است و واحد پول آن دیگر تغییر نمی‌کند.', code: 'CURRENCY_LOCKED' });
    }
    const attendees = await attendeeIds(db, event.id);
    // Moving an event that people already signed up for goes through "change time", which notifies
    // them and lets ticket holders cancel with a full refund.
    if (updatedData.startTime !== undefined && event.startTime && attendees.length) {
      return res.status(409).json({ error: 'این رویداد شرکت‌کننده دارد؛ برای تغییر زمان از دکمه «تغییر زمان» در پنل برگزارکننده استفاده کنید تا به همه اطلاع داده شود.', code: 'USE_POSTPONE' });
    }
    const publishing = updatedData.status === 'PUBLISHED' && event.status !== 'PUBLISHED';
    if ((publishing || (event.status === 'PUBLISHED' && (updatedData.startTime || updatedData.endTime))) && isEventOver(merged)) {
      return res.status(400).json({ error: 'زمان این رویداد گذشته است؛ تاریخ تازه‌ای انتخاب کنید.' });
    }
    // Unpublishing would leave people with a ticket to a page they cannot open.
    if (updatedData.status === 'DRAFT' && event.status === 'PUBLISHED' && attendees.length && !isEventOver(event)) {
      return res.status(409).json({
        error: `این رویداد ${attendees.length.toLocaleString('fa-IR')} شرکت‌کننده دارد و پیش‌نویس نمی‌شود. برای برگزار نشدن، «لغو رویداد» را بزنید تا به همه خبر داده و پول‌ها بازگردانده شود؛ برای توقف ثبت‌نام، ظرفیت را کم کنید.`,
        code: 'HAS_ATTENDEES',
      });
    }
    if (updatedData.capacity !== undefined && updatedData.capacity < event.capacity) {
      const taken = await seatsTaken(db, event);
      if (updatedData.capacity < taken) {
        return res.status(400).json({ error: `تا الان ${taken.toLocaleString('fa-IR')} جا پر شده است؛ ظرفیت نمی‌تواند از آن کمتر باشد.`, code: 'CAPACITY_TOO_LOW' });
      }
    }
    // Turning a free event into a paid one (or raising the price) needs a verified organizer too.
    if (updatedData.cost !== undefined && Number(updatedData.cost) > event.cost && !assertCanSellPaid(req, updatedData.cost, res)) return;
    if (isAdmin(req)) {
      const organizerId = idField(req.body.organizerId, 'برگزارکننده');
      if (organizerId && organizerId !== event.organizerId) {
        const [owner] = await db.select({ id: users.id }).from(users).where(eq(users.id, organizerId));
        if (!owner) return res.status(400).json({ error: 'برگزارکننده انتخاب‌شده وجود ندارد.' });
        updatedData.organizerId = organizerId;
      }
      if (req.body.status === 'HIDDEN') updatedData.status = 'HIDDEN';
    }
    if (Object.keys(updatedData).length > 0) {
      await db.update(events).set(updatedData).where(eq(events.id, event.id));
      welcomeTeam(event.id, updatedData.title || event.title, newTeam);
      // More seats (or publishing again) may let people from the waiting list in.
      if (updatedData.capacity !== undefined || updatedData.status !== undefined) nudgeWaitlist(event.id);
      const others = attendees.filter(id => id !== req.dbUser!.id);
      if (!isEventOver(event)) {
        if (event.status === 'PUBLISHED') tellAttendees(event, merged, others);
        if (updatedData.status !== undefined && (event.status === 'HIDDEN') !== (updatedData.status === 'HIDDEN')) tellVisibility(event, updatedData.status === 'HIDDEN', others);
      }
    }
    if (event.organizerId !== req.dbUser!.id && isAdmin(req)) audit(req, 'event.edit', String(event.id), { title: event.title, fields: Object.keys(updatedData) });
    invalidateEventCaches();
    res.json({ success: true, message: 'رویداد با موفقیت ویرایش شد.' });
  }));

  app.delete('/api/events/:id', limiters.contentWrite, requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const event = await loadEvent(req, res, ownsEvent);
    if (!event) return;
    // Paid tickets must be refunded/cancelled first; deleting would erase the purchase records.
    const [{ active }] = await db.select({ active: sql<number>`count(*)::int` }).from(tickets)
      .where(and(eq(tickets.eventId, event.id), inArray(tickets.status, ['ACTIVE', 'PENDING_PAYMENT']), sql`${tickets.amount} > 0`));
    if (Number(active) > 0) {
      return res.status(409).json({ error: 'این رویداد بلیت فروخته‌شده دارد. ابتدا «لغو رویداد» را بزنید تا پول خریداران بازگردانده شود.' });
    }
    // Neither may an event that was ever paid for: refunds and payment records belong to its orders.
    const [{ paid }] = await db.select({ paid: sql<number>`count(*)::int` }).from(orders)
      .where(and(eq(orders.eventId, event.id), sql`${orders.amount} > 0 AND ${orders.paidAt} IS NOT NULL`));
    if (Number(paid) > 0) {
      return res.status(409).json({ error: 'این رویداد سابقه پرداخت دارد و برای حفظ سوابق مالی حذف نمی‌شود. اگر هنوز برگزار نشده، می‌توانید آن را لغو کنید.' });
    }
    const attendees = ['PUBLISHED', 'HIDDEN'].includes(event.status) && !isEventOver(event) ? await attendeeIds(db, event.id) : [];
    await db.transaction(async (tx) => {
      await tx.delete(interactions).where(eq(interactions.eventId, event.id));
      await tx.delete(tickets).where(eq(tickets.eventId, event.id));
      await tx.delete(orders).where(eq(orders.eventId, event.id));
      await tx.delete(events).where(eq(events.id, event.id));
    });
    for (const id of attendees) {
      if (id === req.dbUser!.id) continue;
      notify(id, {
        type: 'EVENT_CHANGE', title: `رویداد «${event.title}» برگزار نمی‌شود`, body: 'برگزارکننده این رویداد را حذف کرد.',
        dedupeKey: `event-deleted:${event.id}:${id}`, sms: { kind: 'EVENT_CANCELLED', params: { title: event.title } },
      }).catch(() => {});
    }
    if (event.organizerId !== req.dbUser!.id) audit(req, 'event.delete', String(event.id), { title: event.title });
    invalidateEventCaches();
    res.json({ success: true, message: 'رویداد با موفقیت حذف شد.' });
  }));

  // ---------------- Places / chains / vibes / flows ----------------
  app.post('/api/places', limiters.contentWrite, requireRole('ORGANIZER', 'ADMIN'), asyncRoute(async (req: AuthRequest, res) => {
    const payload = buildPlacePayload(req.body, false);
    payload.status = moderatedStatus(req, req.body.status);
    payload.createdById = req.dbUser!.id;
    const [place] = await db.insert(places).values(payload).returning();
    invalidateEventCaches();
    if (place.status === 'PENDING') notifyAdmins('پاتوق جدید در انتظار بررسی', place.name);
    res.json({ ...normalizePlace(place), message: place.status === 'PENDING' ? 'پاتوق ثبت شد و پس از بررسی مدیر منتشر می‌شود.' : undefined });
  }));

  app.post('/api/admin/places', requireAdmin, asyncRoute(async (req: AuthRequest, res) => {
    const [place] = await db.insert(places).values({ ...buildPlacePayload(req.body, false), createdById: req.dbUser!.id }).returning();
    invalidateEventCaches();
    res.json(normalizePlace(place));
  }));

  app.put('/api/admin/places/:id', requireAdmin, asyncRoute(async (req, res) => {
    const [place] = await db.update(places).set(buildPlacePayload(req.body, true)).where(eq(places.id, parseInt(req.params.id, 10))).returning();
    if (!place) return res.status(404).json({ error: 'Place not found' });
    invalidateEventCaches();
    res.json(normalizePlace(place));
  }));

  app.post('/api/chains', limiters.contentWrite, requireRole('ORGANIZER', 'ADMIN'), asyncRoute(async (req: AuthRequest, res) => {
    if (!req.body?.name) return res.status(400).json({ error: 'نام زنجیره الزامی است' });
    const created = await saveChain(null, { ...req.body, status: moderatedStatus(req, req.body.status) }, req.dbUser!);
    if (created!.status === 'PENDING') notifyAdmins('زنجیره جدید در انتظار بررسی', created!.name);
    res.status(201).json(normalizeTaggedItem(created!));
  }));

  app.put('/api/admin/chains/:id', requireAdmin, asyncRoute(async (req: AuthRequest, res) => {
    const updated = await saveChain(parseInt(req.params.id, 10), req.body, req.dbUser!);
    if (!updated) return res.status(404).json({ error: 'Chain not found' });
    res.json(normalizeTaggedItem(updated));
  }));

  app.post('/api/vibes', limiters.contentWrite, requireRole('ORGANIZER', 'ADMIN'), asyncRoute(async (req: AuthRequest, res) => {
    if (!req.body?.title && !req.body?.name) return res.status(400).json({ error: 'عنوان حال و هوا الزامی است' });
    const payload = { ...buildVibePayload(req.body, false), status: moderatedStatus(req, req.body.status), createdById: req.dbUser!.id };
    const [vibe] = await db.insert(vibes).values(payload).returning();
    if (vibe.status === 'PENDING') notifyAdmins('حال و هوای جدید در انتظار بررسی', vibe.title);
    res.status(201).json(normalizeVibe(vibe));
  }));

  app.put('/api/admin/vibes/:id', requireAdmin, asyncRoute(async (req, res) => {
    const [vibe] = await db.update(vibes).set(buildVibePayload(req.body, true)).where(eq(vibes.id, parseInt(req.params.id, 10))).returning();
    if (!vibe) return res.status(404).json({ error: 'Vibe not found' });
    res.json(normalizeVibe(vibe));
  }));

  app.post('/api/flows', limiters.contentWrite, requireRole('ORGANIZER', 'ADMIN'), asyncRoute(async (req: AuthRequest, res) => {
    const payload = { ...buildFlowPayload(req.body, false), status: moderatedStatus(req, req.body.status), createdById: req.dbUser!.id };
    if (!payload.title || payload.tags.length === 0) return res.status(400).json({ error: 'عنوان و تگ الزامی است' });
    const [flow] = await db.insert(flows).values(payload).returning();
    if (flow.status === 'PENDING') notifyAdmins('جریان جدید در انتظار بررسی', flow.title);
    res.status(201).json(normalizeFlow(flow));
  }));

  app.put('/api/admin/flows/:id', requireAdmin, asyncRoute(async (req, res) => {
    const [flow] = await db.update(flows).set(buildFlowPayload(req.body, true)).where(eq(flows.id, parseInt(req.params.id, 10))).returning();
    if (!flow) return res.status(404).json({ error: 'Flow not found' });
    res.json(normalizeFlow(flow));
  }));

  // ---------------- What an organizer added themselves ----------------
  app.get('/api/organizer/content', requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const me = req.dbUser!.id;
    const [p, v, f, c, linked] = await Promise.all([
      db.select().from(places).where(eq(places.createdById, me)).orderBy(desc(places.id)),
      db.select().from(vibes).where(eq(vibes.createdById, me)).orderBy(desc(vibes.id)),
      db.select().from(flows).where(eq(flows.createdById, me)).orderBy(desc(flows.id)),
      db.select().from(chains).where(eq(chains.organizerId, me)).orderBy(desc(chains.id)),
      db.select({ id: events.id, chainId: events.chainId }).from(events).where(and(eq(events.organizerId, me), sql`${events.chainId} IS NOT NULL`)),
    ]);
    res.json({
      data: {
        places: p.map(normalizePlace), vibes: v.map(normalizeVibe), flows: f.map(normalizeFlow),
        chains: c.map(x => ({ ...normalizeTaggedItem(x), eventIds: linked.filter(e => e.chainId === x.id).map(e => e.id) })),
      },
    });
  }));

  // The owner edits their own item; anything but a draft is reviewed again before it is public.
  const OWN_CONTENT = {
    places: { table: places, owner: places.createdById, type: 'پاتوق', build: buildPlacePayload },
    vibes: { table: vibes, owner: vibes.createdById, type: 'حال و هوا', build: buildVibePayload },
    flows: { table: flows, owner: flows.createdById, type: 'جریان', build: buildFlowPayload },
    chains: { table: chains, owner: chains.organizerId, type: 'زنجیره', build: null },
  } as const;
  app.put('/api/organizer/content/:kind/:id', limiters.contentWrite, requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const kind = OWN_CONTENT[req.params.kind as keyof typeof OWN_CONTENT];
    if (!kind) return res.status(404).json({ error: 'مسیر API یافت نشد' });
    const id = parseInt(req.params.id, 10);
    const table: any = kind.table;
    const [row] = await db.select({ status: table.status }).from(table).where(and(eq(table.id, id), eq(kind.owner, req.dbUser!.id)));
    if (!row) return res.status(404).json({ error: 'مورد یافت نشد' });
    if (row.status === 'HIDDEN' && !isAdmin(req)) return res.status(403).json({ error: 'این مورد پس از گزارش تخلف پنهان شده است؛ برای پیگیری با پشتیبانی تماس بگیرید.' });
    const status = moderatedStatus(req, req.body?.status);
    if (kind.build) {
      await db.update(table).set({ ...kind.build(req.body || {}, true), status }).where(eq(table.id, id));
    } else {
      await saveChain(id, { ...req.body, status }, req.dbUser!);
    }
    if (status === 'PENDING') notifyAdmins(`ویرایش ${kind.type} در انتظار بررسی`, String(req.body?.name || req.body?.title || `#${id}`).slice(0, 200));
    invalidateEventCaches();
    res.json({ success: true, status, message: status === 'PENDING' ? 'تغییرات ثبت شد و پس از بررسی مدیر منتشر می‌شود.' : 'ذخیره شد.' });
  }));

  // ---------------- Moderation queue ----------------
  app.get('/api/admin/moderation', requireAdmin, asyncRoute(async (req, res) => {
    const [pendingPlaces, pendingVibes, pendingFlows, pendingChains, pendingHubs] = await Promise.all([
      db.select().from(places).where(eq(places.status, 'PENDING')),
      db.select().from(vibes).where(eq(vibes.status, 'PENDING')),
      db.select().from(flows).where(eq(flows.status, 'PENDING')),
      db.select().from(chains).where(eq(chains.status, 'PENDING')),
      db.select().from(hubs).where(eq(hubs.status, 'PENDING')),
    ]);
    const chainIds = pendingChains.map(c => c.id);
    const chainEvents = chainIds.length ? await db.select({ id: events.id, title: events.title, chainId: events.chainId }).from(events).where(inArray(events.chainId, chainIds)) : [];
    const items: ModerationItem[] = [
      ...pendingPlaces.map(normalizePlace).map(p => ({
        type: 'PLACE', id: p.id, title: p.name, description: p.description, createdById: p.createdById, createdAt: p.createdAt, city: p.city,
        address: p.address, lat: p.lat, lng: p.lng, images: [p.imageUrl, ...parseJsonArray(p.galleryUrls)], tags: [p.type, ...parseJsonArray(p.amenities)], hours: p.workingHours,
      })),
      ...pendingVibes.map(normalizeVibe).map(v => ({
        type: 'VIBE', id: v.id, title: v.title, description: v.description, createdById: v.createdById, createdAt: v.createdAt, city: v.city,
        address: v.areaName, lat: v.centerLat, lng: v.centerLng, images: parseJsonArray(v.imageUrls), tags: parseJsonArray(v.tags), hours: v.bestTimeToExperience,
      })),
      ...pendingFlows.map(f => ({
        type: 'FLOW', id: f.id, title: f.title, description: f.description, createdById: f.createdById, createdAt: f.createdAt, city: f.city,
        images: [f.coverImage], tags: parseJsonArray(f.tags), from: f.activeFrom, to: f.activeTo,
      })),
      ...pendingChains.map(c => ({
        type: 'CHAIN', id: c.id, title: c.name, description: c.description, createdById: c.organizerId, createdAt: c.createdAt, city: c.city,
        images: [c.coverImage], tags: parseJsonArray(c.tags), events: chainEvents.filter(e => e.chainId === c.id).map(e => ({ id: e.id, title: e.title })),
      })),
      ...pendingHubs.map(h => ({
        type: 'HUB', id: h.id, title: h.name, description: h.description, createdById: h.ownerId, createdAt: h.createdAt, city: h.city, images: [h.imageUrl], tags: [h.type],
      })),
    ];
    const names = new Map((await db.select({ id: users.id, name: users.name }).from(users)
      .where(inArray(users.id, [0, ...items.map(i => i.createdById).filter((id): id is number => Boolean(id))]))).map(u => [u.id, u.name]));
    res.json({ data: items.map(i => ({ ...i, images: i.images.filter(Boolean), createdByName: names.get(i.createdById!) || null })) });
  }));

  app.post('/api/admin/moderation/:type/:id', requireAdmin, asyncRoute(async (req, res) => {
    const type = String(req.params.type).toUpperCase() as ModeratedType;
    const id = parseInt(req.params.id, 10);
    const action = req.body?.action;
    if (!(type in MODERATED_TABLES) || !['approve', 'reject'].includes(action)) {
      return res.status(400).json({ error: 'درخواست نامعتبر است' });
    }
    const table: any = MODERATED_TABLES[type];
    const status = action === 'approve' ? 'PUBLISHED' : 'REJECTED';
    const [row] = await db.update(table).set({ status }).where(and(eq(table.id, id), eq(table.status, 'PENDING'))).returning();
    if (!row) return res.status(404).json({ error: 'این مورد دیگر در انتظار بررسی نیست.' });
    invalidateEventCaches();
    const ownerId = type === 'CHAIN' ? row.organizerId : type === 'HUB' ? row.ownerId : row.createdById;
    const title = row.name || row.title;
    if (ownerId) {
      notify(ownerId, {
        type: 'MODERATION',
        title: action === 'approve' ? 'محتوای شما منتشر شد' : 'محتوای شما تأیید نشد',
        body: action === 'approve' ? `«${title}» اکنون برای همه قابل مشاهده است.` : `«${title}» پس از بررسی منتشر نشد.${req.body.reason ? ' دلیل: ' + String(req.body.reason).slice(0, 300) : ''}`,
      }).catch(() => {});
    }
    res.json({ success: true, status });
  }));

  // ---------------- Reports ----------------
  app.post('/api/reports', limiters.social, requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const targetType = String(req.body?.targetType || '').toUpperCase() as ReportableType;
    const targetId = Number(req.body?.targetId);
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 100) : '';
    if (!(targetType in REPORTABLE) || !Number.isInteger(targetId) || targetId < 1 || targetId > 2147483647 || !reason) {
      return res.status(400).json({ error: 'اطلاعات گزارش ناقص است' });
    }
    const table: any = REPORTABLE[targetType];
    const [target] = await db.select({ id: table.id }).from(table).where(eq(table.id, targetId));
    if (!target) return res.status(404).json({ error: 'مورد گزارش‌شده یافت نشد' });

    const inserted = await db.insert(reports).values({
      reporterId: req.dbUser!.id,
      targetType,
      targetId,
      reason,
      details: typeof req.body.details === 'string' ? req.body.details.slice(0, 1000) : null,
    }).onConflictDoNothing().returning();
    if (!inserted[0]) return res.json({ success: true, message: 'گزارش شما قبلاً ثبت شده است.' });

    // Many independent reports take the item down until an admin reviews it. An event people hold
    // tickets for is left to the admins.
    let hidden = false, held = false;
    if (await trustedReports(targetType, targetId) >= AUTO_HIDE_REPORTS) {
      held = targetType === 'EVENT' && (await attendeeIds(db, targetId)).length > 0;
      const [now] = await db.select({ status: table.status }).from(table).where(eq(table.id, targetId));
      if (!held && now?.status === 'PUBLISHED') {
        hidden = true;
        await setTargetStatus(targetType, targetId, 'HIDDEN');
        invalidateEventCaches();
        notifyHidden(targetType, targetId, 'چند گزارش از کاربران، تا بررسی مدیر').catch(() => {});
      }
    }
    notifyAdmins(held ? 'رویداد با شرکت‌کننده چند گزارش دارد' : 'گزارش تخلف جدید', `${reason} (${targetType} #${targetId})${hidden ? ' — تا بررسی شما پنهان شد.' : held ? ' — پنهان نشد؛ لطفاً زود بررسی کنید.' : ''}`);
    res.status(201).json({ success: true, message: 'گزارش شما ثبت شد. ممنون که به سالم ماندن می‌ونت کمک می‌کنید.' });
  }));

  app.get('/api/admin/reports', requireAdmin, asyncRoute(async (req, res) => {
    const status = ['OPEN', 'RESOLVED', 'DISMISSED'].includes(String(req.query.status)) ? String(req.query.status) : 'OPEN';
    const rows = await db.select({
      id: reports.id, targetType: reports.targetType, targetId: reports.targetId, reason: reports.reason,
      details: reports.details, status: reports.status, createdAt: reports.createdAt, reporterName: users.name,
    }).from(reports).leftJoin(users, eq(reports.reporterId, users.id))
      .where(eq(reports.status, status)).orderBy(desc(reports.createdAt)).limit(200);
    res.json({ data: rows });
  }));

  app.post('/api/admin/reports/:id', requireAdmin, asyncRoute(async (req: AuthRequest, res) => {
    const id = parseInt(req.params.id, 10);
    const action = req.body?.action;
    if (!['dismiss', 'hide', 'restore'].includes(action)) return res.status(400).json({ error: 'اقدام نامعتبر است' });
    const [report] = await db.select().from(reports).where(eq(reports.id, id));
    if (!report) return res.status(404).json({ error: 'گزارش یافت نشد' });
    const type = report.targetType as ReportableType;

    if (action === 'hide') await setTargetStatus(type, report.targetId, 'HIDDEN');
    if (action === 'restore') await setTargetStatus(type, report.targetId, 'PUBLISHED');
    // Resolving one report resolves every open report about the same item.
    await db.update(reports)
      .set({ status: action === 'dismiss' || action === 'restore' ? 'DISMISSED' : 'RESOLVED', resolvedById: req.dbUser!.id })
      .where(and(eq(reports.targetType, report.targetType), eq(reports.targetId, report.targetId), eq(reports.status, 'OPEN')));
    invalidateEventCaches();

    if (action === 'hide') notifyHidden(type, report.targetId, report.reason).catch(() => {});
    res.json({ success: true });
  }));
}
