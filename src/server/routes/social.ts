import { Express } from 'express';
import crypto from 'crypto';
import { eq, and, or, sql, desc, isNull, inArray } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { events, interactions, tickets, hubs, hubMembers, reports, notifications, pushSubscriptions, trips } from '../../db/schema.ts';
import { queryEvents } from '../../db/events.ts';
import { AuthRequest, requireAuth, requireAdmin, isAdmin } from '../../middleware/auth.ts';
import { asyncRoute, limiters, parsePaging } from '../infra.ts';
import { InputError, formatEvents, textField } from '../helpers.ts';
import { cleanImageUrl } from '../../lib/links.ts';
import { isEventOver } from '../../lib/time.ts';
import { audit } from '../audit.ts';
import { canRunEvent } from '../eventAccess.ts';
import { notifyAdmins } from './content.ts';
import { invalidateCachePattern } from '../../lib/sharedStore.ts';
import { revokeInteraction, rewardInteraction } from '../../lib/points.ts';
import { getVapidPublicKey } from '../../lib/notifications.ts';
import { RSVP_POINTS } from './commerce.ts';
import { seatsTaken } from '../seats.ts';
import { convertWaitlist, nudgeWaitlist } from '../waitlist.ts';

// SAVE, RSVP and NOT_INTERESTED ("not for me", which tunes the "for you" feed) toggle; VIEW and
// SHARE are recorded (and rewarded) once per user and event.
// Points come from the ledger (see points.ts): once per event, up to a daily limit, and never for
// one's own events or ones that are over; undoing takes back what was earned.
const INTERACTION_POINTS: Record<string, number> = { RSVP: RSVP_POINTS, SAVE: 10, VIEW: 1, SHARE: 50, NOT_INTERESTED: 0 };
const MAX_TRIPS = 50;
const TOGGLE_TYPES = ['SAVE', 'RSVP', 'NOT_INTERESTED'];

export function registerSocialRoutes(app: Express) {
  app.post('/api/interactions', requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const { eventId, type } = req.body || {};
    const metadata = req.body?.metadata && JSON.stringify(req.body.metadata).length <= 2000 ? req.body.metadata : null;
    const userId = req.dbUser!.id;
    const parsedEventId = Number(eventId);
    if (!Number.isInteger(parsedEventId) || parsedEventId < 1 || parsedEventId > 2147483647 || typeof type !== 'string' || !Object.hasOwn(INTERACTION_POINTS, type)) {
      return res.status(400).json({ error: 'اطلاعات تعامل نامعتبر است' });
    }

    const outcome = await db.transaction(async (tx) => {
      // Only RSVPs compete for capacity, so only they lock the event row.
      const eventQuery = tx.select().from(events).where(eq(events.id, parsedEventId));
      const [event] = type === 'RSVP' ? await eventQuery.for('update') : await eventQuery;
      if (!event) return { status: 404, body: { error: 'رویداد مورد نظر یافت نشد.' } };

      const match = and(eq(interactions.userId, userId), eq(interactions.eventId, parsedEventId), eq(interactions.type, type));
      const existing = await tx.select({ id: interactions.id }).from(interactions).where(match).limit(1);
      const points = INTERACTION_POINTS[type];

      if (existing.length > 0) {
        if (!TOGGLE_TYPES.includes(type)) return { status: 200, body: { success: true, action: 'exists', pointsAwarded: 0 } };
        if (type === 'RSVP') {
          // Attendance backed by a ticket is cancelled through the ticket (refund rules apply).
          const [{ active }] = await tx.select({ active: sql<number>`count(*)::int` }).from(tickets)
            .where(and(eq(tickets.userId, userId), eq(tickets.eventId, parsedEventId), eq(tickets.status, 'ACTIVE')));
          if (Number(active) > 0) {
            return { status: 409, body: { error: 'برای این رویداد بلیت دارید. برای انصراف، بلیت را از بخش «بلیت‌های من» لغو کنید.', code: 'HAS_TICKETS' } };
          }
        }
        await tx.delete(interactions).where(match);
        await revokeInteraction(tx, userId, type, parsedEventId);
        return { status: 200, body: { success: true, action: type === 'SAVE' ? 'unsaved' : type === 'RSVP' ? 'unrsvped' : 'removed', pointsAwarded: 0 }, freedSeat: type === 'RSVP' };
      }

      // Something already saved can always be removed (above); only visible events can be added.
      const running = canRunEvent(req, event);
      if (!['PUBLISHED', 'CANCELLED'].includes(event.status) && !running) return { status: 404, body: { error: 'رویداد مورد نظر یافت نشد.' } };

      if (type === 'RSVP') {
        if (isEventOver(event)) return { status: 400, body: { error: 'این رویداد برگزار شده است.', code: 'EVENT_OVER' } };
        if (event.status !== 'PUBLISHED') return { status: 400, body: { error: 'این رویداد در حال حاضر قابل ثبت‌نام نیست.' } };
        if (event.cost > 0) {
          return { status: 400, body: { error: 'برای این رویداد باید بلیت تهیه کنید.', code: 'NEEDS_TICKET' } };
        }
        if (await seatsTaken(tx, event, userId) >= event.capacity) {
          return { status: 400, body: { error: 'ظرفیت این رویداد تکمیل شده است.', code: 'FULL' } };
        }
      }

      const [interaction] = await tx.insert(interactions).values({ userId, eventId: parsedEventId, type, metadata }).onConflictDoNothing().returning();
      if (!interaction) return { status: 200, body: { success: true, action: 'exists', pointsAwarded: 0 } };
      if (type === 'RSVP') await convertWaitlist(tx, parsedEventId, userId);
      const earns = event.status === 'PUBLISHED' && !running && !isEventOver(event);
      const awarded = earns ? await rewardInteraction(tx, userId, type, points, parsedEventId) : 0;
      return { status: 201, body: { success: true, action: 'created', data: interaction, pointsAwarded: awarded } };
    });

    if ((outcome.body as any).pointsAwarded !== undefined) invalidateCachePattern('leaderboard');
    if ((outcome as any).freedSeat) nudgeWaitlist(parsedEventId);
    res.status(outcome.status).json(outcome.body);
  }));

  // ---------------- Hubs (communities) ----------------
  // A public group is listed once an admin has seen it. A private one is never listed: people get in
  // with its link, which carries the join key.
  const memberCount = sql<number>`(SELECT count(*)::int FROM hub_members m WHERE m.hub_id = ${hubs.id})`;
  const isMemberOf = (userId: number) => sql<boolean>`EXISTS (SELECT 1 FROM hub_members m WHERE m.hub_id = ${hubs.id} AND m.user_id = ${userId})`;
  const HUB_TYPES = ['عمومی', 'خصوصی'];

  function hubView(row: { hub: typeof hubs.$inferSelect; members: number; isMember: boolean }, userId: number) {
    const { joinKey, ...hub } = row.hub;
    const inside = row.isMember || hub.ownerId === userId;
    return { ...hub, isPrivate: hub.type === 'خصوصی', followersCount: Number(row.members), isMember: row.isMember, isOwner: hub.ownerId === userId, ...(inside ? { joinKey } : {}) };
  }

  /** The group, when this person may see it: public ones, their own, and private ones with the link. */
  async function visibleHub(req: AuthRequest, id: string) {
    const userId = req.dbUser?.id ?? -1;
    const [row] = await db.select({ hub: hubs, members: memberCount, isMember: isMemberOf(userId) }).from(hubs).where(eq(hubs.id, parseInt(id, 10)));
    if (!row) return null;
    const { hub } = row;
    if (hub.ownerId === userId || isAdmin(req)) return row;
    if (hub.status === 'HIDDEN') return null;
    if (row.isMember) return row;
    if (hub.type === 'خصوصی') return hub.joinKey && (req.query.key === hub.joinKey || req.body?.key === hub.joinKey) ? row : null;
    return hub.status === 'PUBLISHED' ? row : null;
  }

  function hubFields(body: any) {
    const name = textField(body?.name, 'نام اکیپ', 100);
    if (!name) throw new InputError('نام اکیپ الزامی است');
    const imageUrl = textField(body?.imageUrl, 'تصویر', 2000);
    if (imageUrl && !cleanImageUrl(imageUrl)) throw new InputError('نشانی تصویر درست نیست.');
    return {
      name, description: textField(body?.description, 'توضیحات', 2000), imageUrl: imageUrl && cleanImageUrl(imageUrl),
      type: HUB_TYPES.includes(body?.type) ? body.type as string : 'عمومی',
    };
  }

  app.get('/api/hubs', asyncRoute(async (req: AuthRequest, res) => {
    const userId = req.dbUser?.id ?? -1;
    const rows = await db.select({ hub: hubs, members: memberCount, isMember: isMemberOf(userId) }).from(hubs)
      .where(or(and(eq(hubs.status, 'PUBLISHED'), sql`${hubs.type} <> 'خصوصی'`), eq(hubs.ownerId, userId), and(isMemberOf(userId), sql`${hubs.status} <> 'HIDDEN'`)))
      .orderBy(desc(hubs.createdAt)).limit(500);
    res.json({ data: rows.map(r => hubView(r, userId)) });
  }));

  app.get('/api/hubs/:id', asyncRoute(async (req: AuthRequest, res) => {
    const row = await visibleHub(req, req.params.id);
    if (!row) return res.status(404).json({ error: 'اکیپ یافت نشد' });
    res.json({ data: hubView(row, req.dbUser?.id ?? -1) });
  }));

  app.post('/api/hubs', limiters.contentWrite, requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const me = req.dbUser!;
    const fields = hubFields(req.body);
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(hubs).where(eq(hubs.ownerId, me.id));
    if (Number(n) >= 20 && !isAdmin(req)) return res.status(429).json({ error: 'تعداد اکیپ‌های شما به سقف رسیده است.' });
    const status = isAdmin(req) || fields.type === 'خصوصی' ? 'PUBLISHED' : 'PENDING';
    const hub = await db.transaction(async (tx) => {
      const [created] = await tx.insert(hubs).values({
        ...fields, status, city: textField(req.body.city, 'شهر', 50) || me.city || 'تهران',
        joinKey: crypto.randomBytes(9).toString('base64url'), ownerId: me.id, followersCount: 1,
      }).returning();
      // The creator is the first member.
      await tx.insert(hubMembers).values({ hubId: created.id, userId: me.id });
      return created;
    });
    if (status === 'PENDING') notifyAdmins('اکیپ جدید در انتظار بررسی', hub.name);
    res.status(201).json({ data: hubView({ hub, members: 1, isMember: true }, me.id), message: status === 'PENDING' ? 'اکیپ ساخته شد و پس از بررسی مدیر برای همه دیده می‌شود.' : 'اکیپ با موفقیت ایجاد شد.' });
  }));

  app.put('/api/hubs/:id', limiters.contentWrite, requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const [hub] = await db.select().from(hubs).where(eq(hubs.id, parseInt(req.params.id, 10)));
    if (!hub || (hub.ownerId !== req.dbUser!.id && !isAdmin(req))) return res.status(404).json({ error: 'اکیپ یافت نشد' });
    if (hub.status === 'HIDDEN' && !isAdmin(req)) return res.status(403).json({ error: 'این اکیپ پس از گزارش تخلف پنهان شده است؛ برای پیگیری با پشتیبانی تماس بگیرید.' });
    const fields = hubFields(req.body);
    const changed = fields.name !== hub.name || fields.description !== hub.description || fields.imageUrl !== hub.imageUrl || fields.type !== hub.type;
    const status = isAdmin(req) || !changed ? hub.status : fields.type === 'خصوصی' ? 'PUBLISHED' : 'PENDING';
    await db.update(hubs).set({ ...fields, status }).where(eq(hubs.id, hub.id));
    if (hub.ownerId !== req.dbUser!.id) audit(req, 'hub.edit', String(hub.id), { name: hub.name });
    if (status === 'PENDING' && changed) notifyAdmins('ویرایش اکیپ در انتظار بررسی', fields.name);
    const row = await visibleHub(req, req.params.id);
    res.json({ data: hubView(row!, req.dbUser!.id), message: status === 'PENDING' ? 'تغییرات ثبت شد و پس از بررسی مدیر برای همه دیده می‌شود.' : 'اکیپ ذخیره شد.' });
  }));

  async function deleteHub(hubId: number) {
    await db.transaction(async (tx) => {
      await tx.update(events).set({ hubId: null }).where(eq(events.hubId, hubId));
      await tx.execute(sql`UPDATE events SET hub_ids = (
          SELECT coalesce(jsonb_agg(v), '[]'::jsonb) FROM jsonb_array_elements(hub_ids) v WHERE v <> to_jsonb(${hubId}::int)
        ) WHERE jsonb_typeof(hub_ids) = 'array' AND hub_ids @> ${JSON.stringify([hubId])}::jsonb`);
      await tx.update(reports).set({ status: 'RESOLVED' }).where(and(eq(reports.targetType, 'HUB'), eq(reports.targetId, hubId), eq(reports.status, 'OPEN')));
      await tx.delete(hubMembers).where(eq(hubMembers.hubId, hubId));
      await tx.delete(hubs).where(eq(hubs.id, hubId));
    });
  }

  app.delete('/api/hubs/:id', requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const [hub] = await db.select().from(hubs).where(eq(hubs.id, parseInt(req.params.id, 10)));
    if (!hub || hub.ownerId !== req.dbUser!.id) return res.status(404).json({ error: 'اکیپ یافت نشد' });
    await deleteHub(hub.id);
    res.json({ success: true, message: 'اکیپ حذف شد.' });
  }));

  app.post('/api/hubs/:id/join', limiters.social, requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const row = await visibleHub(req, req.params.id);
    if (!row) return res.status(404).json({ error: 'اکیپ یافت نشد' });
    const hubId = row.hub.id;
    await db.insert(hubMembers).values({ hubId, userId: req.dbUser!.id }).onConflictDoNothing();
    const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(hubMembers).where(eq(hubMembers.hubId, hubId));
    await db.update(hubs).set({ followersCount: Number(count) }).where(eq(hubs.id, hubId));
    res.json({ success: true, isMember: true, followersCount: Number(count) });
  }));

  app.delete('/api/hubs/:id/join', limiters.social, requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const hubId = parseInt(req.params.id, 10);
    const [hub] = await db.select().from(hubs).where(eq(hubs.id, hubId));
    if (!hub) return res.status(404).json({ error: 'اکیپ یافت نشد' });
    if (hub.ownerId === req.dbUser!.id) return res.status(400).json({ error: 'سازنده اکیپ نمی‌تواند آن را ترک کند.' });
    await db.delete(hubMembers).where(and(eq(hubMembers.hubId, hubId), eq(hubMembers.userId, req.dbUser!.id)));
    const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(hubMembers).where(eq(hubMembers.hubId, hubId));
    await db.update(hubs).set({ followersCount: Number(count) }).where(eq(hubs.id, hubId));
    res.json({ success: true, isMember: false, followersCount: Number(count) });
  }));

  app.get('/api/hubs/:id/events', asyncRoute(async (req: AuthRequest, res) => {
    const row = await visibleHub(req, req.params.id);
    if (!row) return res.status(404).json({ error: 'اکیپ یافت نشد' });
    const { limit, offset } = parsePaging(req.query, 20, 50);
    const { items, hasMore } = await queryEvents({ hubId: row.hub.id, limit, offset });
    res.json({ data: await formatEvents(items), hasMore });
  }));

  app.delete('/api/admin/hubs/:id', requireAdmin, asyncRoute(async (req, res) => {
    await deleteHub(parseInt(req.params.id, 10));
    res.json({ success: true });
  }));

  // ---------------- Notifications ----------------
  app.get('/api/notifications', requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const { limit, offset } = parsePaging(req.query, 30, 100);
    const rows = await db.select().from(notifications).where(eq(notifications.userId, req.dbUser!.id))
      .orderBy(desc(notifications.createdAt)).limit(limit).offset(offset);
    const [{ unread }] = await db.select({ unread: sql<number>`count(*)::int` }).from(notifications)
      .where(and(eq(notifications.userId, req.dbUser!.id), isNull(notifications.readAt)));
    res.json({ data: rows, unread: Number(unread) });
  }));

  app.get('/api/notifications/unread-count', requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const [{ unread }] = await db.select({ unread: sql<number>`count(*)::int` }).from(notifications)
      .where(and(eq(notifications.userId, req.dbUser!.id), isNull(notifications.readAt)));
    res.json({ unread: Number(unread) });
  }));

  app.post('/api/notifications/read', requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter((n: number) => Number.isInteger(n) && Math.abs(n) <= 2147483647).slice(0, 1000) : null;
    await db.update(notifications).set({ readAt: new Date() }).where(and(
      eq(notifications.userId, req.dbUser!.id),
      isNull(notifications.readAt),
      ids ? inArray(notifications.id, ids.length ? ids : [-1]) : undefined
    ));
    res.json({ success: true });
  }));

  app.get('/api/push/public-key', (req, res) => {
    res.json({ publicKey: getVapidPublicKey() });
  });

  app.post('/api/push/subscribe', limiters.social, requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const sub = req.body?.subscription;
    if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth || !/^https:\/\//.test(sub.endpoint)) {
      return res.status(400).json({ error: 'اشتراک اعلان نامعتبر است' });
    }
    await db.insert(pushSubscriptions).values({ userId: req.dbUser!.id, endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } })
      .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { userId: req.dbUser!.id, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } } });
    res.json({ success: true });
  }));

  app.post('/api/push/unsubscribe', requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    if (typeof req.body?.endpoint === 'string') {
      await db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.endpoint, req.body.endpoint), eq(pushSubscriptions.userId, req.dbUser!.id)));
    }
    res.json({ success: true });
  }));

  // ---------------- Saved trip plans ----------------
  app.get('/api/trips', requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const rows = await db.select().from(trips).where(eq(trips.userId, req.dbUser!.id)).orderBy(desc(trips.updatedAt)).limit(50);
    res.json({ data: rows.map(t => ({ ...(t.data as any), id: t.id, isPublic: t.isPublic, createdAt: t.createdAt })) });
  }));

  app.post('/api/trips', limiters.social, requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const raw = req.body?.data;
    if (!raw || typeof raw !== 'object' || !String(raw.city || '').trim() || !(Array.isArray(raw.events) || Array.isArray(raw.days))) {
      return res.status(400).json({ error: 'برنامه سفر نامعتبر است' });
    }
    // Only what the trip view needs is stored; the events are refreshed when the trip is opened.
    const data = {
      ...raw,
      events: (Array.isArray(raw.events) ? raw.events : []).slice(0, 200).map((e: any) => ({
        id: e?.id, title: e?.title, startTime: e?.startTime ?? null, endTime: e?.endTime ?? null, fuzzyTime: e?.fuzzyTime ?? null,
        address: e?.address ?? e?.location?.address ?? null, imageUrl: e?.imageUrl ?? null, cost: e?.cost ?? 0,
      })),
    };
    const json = JSON.stringify(data);
    if (json.length > 200_000) return res.status(413).json({ error: 'برنامه سفر بیش از حد بزرگ است' });
    const requestedId = typeof req.body.id === 'string' ? req.body.id : null;
    // Private unless the person shares it.
    const isPublic = req.body.isPublic === true;
    const title = String(data.title || 'برنامه سفر').slice(0, 200);
    const city = String(data.city || '').slice(0, 50);

    if (requestedId) {
      const [existing] = await db.select().from(trips).where(eq(trips.id, requestedId));
      if (existing && existing.userId === req.dbUser!.id) {
        const [updated] = await db.update(trips).set({ data, title, city, isPublic, updatedAt: new Date() }).where(eq(trips.id, requestedId)).returning();
        return res.json({ data: { ...(updated.data as any), id: updated.id, isPublic: updated.isPublic } });
      }
    }
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(trips).where(eq(trips.userId, req.dbUser!.id));
    if (Number(n) >= MAX_TRIPS) return res.status(429).json({ error: `حداکثر ${MAX_TRIPS.toLocaleString('fa-IR')} برنامه سفر می‌توانید داشته باشید؛ یکی از برنامه‌های قدیمی را حذف کنید.` });
    const [created] = await db.insert(trips).values({ id: crypto.randomUUID(), userId: req.dbUser!.id, title, city, data, isPublic }).returning();
    res.status(201).json({ data: { ...(created.data as any), id: created.id, isPublic: created.isPublic } });
  }));

  // Shared trip links work for anyone when the trip is public.
  app.get('/api/trips/:id', asyncRoute(async (req: AuthRequest, res) => {
    const [trip] = await db.select().from(trips).where(eq(trips.id, req.params.id));
    if (!trip || (!trip.isPublic && trip.userId !== req.dbUser?.id)) return res.status(404).json({ error: 'برنامه سفر یافت نشد' });
    res.json({ data: { ...(trip.data as any), id: trip.id, isPublic: trip.isPublic, isOwner: trip.userId === req.dbUser?.id } });
  }));

  app.delete('/api/trips/:id', requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    await db.delete(trips).where(and(eq(trips.id, req.params.id), eq(trips.userId, req.dbUser!.id)));
    res.json({ success: true });
  }));
}
