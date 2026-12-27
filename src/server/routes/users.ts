import { Express } from 'express';
import { eq, desc, and, inArray, isNull } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { events, users, interactions } from '../../db/schema.ts';
import { getSavedEvents, getRsvpEvents } from '../../db/events.ts';
import { AuthRequest, requireAuth, requireAdmin, requireSelfOrAdmin, isAdmin } from '../../middleware/auth.ts';
import { asyncRoute, limiters } from '../infra.ts';
import { InputError, PUBLIC_USER_FIELDS, intField, linkFields, textField, toPublicUser, parseJsonArray, formatEvents } from '../helpers.ts';
import { cleanImageUrl } from '../../lib/links.ts';
import { getFromCache, setToCache, invalidateCachePattern } from '../../lib/sharedStore.ts';
import { changePoints, getPointHistory, levelFor, POINT_VALUE_TOMAN, MAX_POINTS_SHARE } from '../../lib/points.ts';
import { notify } from '../../lib/notifications.ts';
import { DELETED_PREFIX, notDeleted, selfView } from '../accounts.ts';

export function registerUserRoutes(app: Express) {
  app.get('/api/users/leaderboard', asyncRoute(async (req, res) => {
    const cached = await getFromCache('leaderboard');
    if (cached) return res.json({ data: cached });
    const leaderboard = (await db.select({ id: users.id, name: users.name, points: users.points }).from(users).where(and(notDeleted(), isNull(users.blockedAt))).orderBy(desc(users.points)).limit(10))
      .map(u => ({ ...u, name: u.name.trim().split(/\s+/)[0] || u.name, level: levelFor(u.points) })); // anyone can see this list: first names only
    await setToCache('leaderboard', leaderboard, 10000);
    res.json({ data: leaderboard });
  }));

  app.get('/api/users/me/points', requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const me = req.dbUser!;
    res.json({
      data: {
        points: me.points,
        level: levelFor(me.points),
        inviteCode: me.inviteCode,
        redeem: { pointValueToman: POINT_VALUE_TOMAN, maxShare: MAX_POINTS_SHARE },
        history: await getPointHistory(me.id),
      }
    });
  }));

  // Manual point adjustment is an admin tool; regular users earn points through server-side actions only.
  app.post('/api/users/:id/points', requireAdmin, asyncRoute(async (req: AuthRequest, res) => {
    const userId = parseInt(req.params.id, 10);
    const points = intField(req.body?.points, 'مقدار امتیاز', -1_000_000, 1_000_000, 0);
    if (!points) return res.status(400).json({ error: 'مقدار امتیاز نامعتبر است' });
    await db.transaction(tx => changePoints(tx, userId, points, 'ADMIN_ADJUSTMENT', { type: 'USER', id: req.dbUser!.id }));
    invalidateCachePattern('leaderboard');
    res.json({ success: true });
  }));

  // Organizer accounts are reviewed by an admin before they can publish events.
  app.post('/api/users/me/organizer-request', limiters.account, requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const me = req.dbUser!;
    if (me.role !== 'USER') return res.json({ success: true, status: 'APPROVED', message: 'حساب شما از قبل برگزارکننده است.' });
    if (me.organizerStatus === 'PENDING') return res.json({ success: true, status: 'PENDING', message: 'درخواست شما در حال بررسی است.' });
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 1000) : '';
    if (note.length < 10) {
      return res.status(400).json({ error: 'لطفاً در چند جمله درباره خودتان و رویدادهایی که برگزار می‌کنید توضیح دهید.' });
    }
    await db.update(users).set({ organizerStatus: 'PENDING', organizerRequestNote: note }).where(eq(users.id, me.id));
    const admins = await db.select({ id: users.id }).from(users).where(eq(users.role, 'ADMIN'));
    for (const a of admins) {
      notify(a.id, { type: 'ORGANIZER_REQUEST', title: 'درخواست جدید برگزارکننده', body: `${me.name} درخواست حساب برگزارکننده داده است.`, url: '/admin' }).catch(() => {});
    }
    res.json({ success: true, status: 'PENDING', message: 'درخواست شما ثبت شد و پس از بررسی نتیجه اعلام می‌شود.' });
  }));

  // Removes the viewing history used for recommendations (saves, RSVPs and tickets are kept).
  app.delete('/api/users/me/history', requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const deleted = await db.delete(interactions)
      .where(and(eq(interactions.userId, req.dbUser!.id), inArray(interactions.type, ['VIEW'])))
      .returning({ id: interactions.id });
    res.json({ success: true, deleted: deleted.length, message: 'تاریخچه بازدیدهای شما پاک شد.' });
  }));

  // Reminder SMS on/off (ticket and login SMS are always sent).
  app.put('/api/users/me/sms-preferences', requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    if (typeof req.body?.reminders !== 'boolean') return res.status(400).json({ error: 'مقدار نامعتبر است' });
    const [u] = await db.update(users).set({ smsReminders: req.body.reminders }).where(eq(users.id, req.dbUser!.id)).returning();
    res.json({ data: { reminders: u.smsReminders } });
  }));

  app.get('/api/users/:id/saved', requireSelfOrAdmin('id'), asyncRoute(async (req, res) => {
    res.json({ data: await formatEvents(await getSavedEvents(parseInt(req.params.id, 10))) });
  }));

  app.get('/api/users/:id/rsvped', requireSelfOrAdmin('id'), asyncRoute(async (req, res) => {
    res.json({ data: await formatEvents(await getRsvpEvents(parseInt(req.params.id, 10))) });
  }));

  // Organizers have a public page. Everyone else's profile is for themselves (and admins): ids are
  // consecutive, so a public one would be a list of all members with their full names.
  app.get('/api/users/:id/profile', asyncRoute(async (req: AuthRequest, res) => {
    const userId = parseInt(req.params.id, 10);
    const [user] = await db.select().from(users).where(eq(users.id, userId));
    const canSeePrivate = req.dbUser?.id === user?.id || isAdmin(req);
    if (!user || ((user.blockedAt || user.uid.startsWith(DELETED_PREFIX)) && !canSeePrivate)) return res.status(404).json({ error: 'کاربر یافت نشد' });
    if (!canSeePrivate && user.role === 'USER') {
      const [organized] = await db.select({ id: events.id }).from(events).where(and(eq(events.organizerId, userId), eq(events.status, 'PUBLISHED'))).limit(1);
      if (!organized) return res.status(404).json({ error: 'کاربر یافت نشد' });
    }
    res.json({ data: canSeePrivate ? selfView(user) : { ...toPublicUser(user), level: levelFor(user.points) } });
  }));

  app.put('/api/users/:id/profile', requireSelfOrAdmin('id'), asyncRoute(async (req, res) => {
    const userId = parseInt(req.params.id, 10);
    const body = req.body || {};
    const update: any = linkFields(body);
    const name = textField(body.name, 'نام', 100), city = textField(body.city, 'شهر', 50);
    if (name) update.name = name;
    if (city) update.city = city;
    if (body.bio !== undefined) update.bio = textField(body.bio, 'معرفی', 2000);
    if (body.organizerType !== undefined) update.organizerType = textField(body.organizerType, 'نوع برگزارکننده', 50) || 'INDIVIDUAL';
    if (body.coverImage !== undefined) {
      const cover = textField(body.coverImage, 'تصویر', 2000);
      update.coverImage = cover && cleanImageUrl(cover);
      if (cover && !update.coverImage) throw new InputError('نشانی تصویر درست نیست.');
    }
    if (body.advancedDetails !== undefined && typeof body.advancedDetails === 'object') {
      if (JSON.stringify(body.advancedDetails).length > 20_000) throw new InputError('جزئیات تکمیلی بیش از حد طولانی است.');
      update.advancedDetails = body.advancedDetails || {};
    }
    if (Object.keys(update).length === 0) {
      return res.status(400).json({ error: 'هیچ فیلدی برای ذخیره ارسال نشده است' });
    }
    const [user] = await db.update(users).set(update).where(eq(users.id, userId)).returning();
    res.json({ message: 'پروفایل با موفقیت ذخیره شد.', data: selfView(user) });
  }));

  app.put('/api/users/:id/preferences', requireSelfOrAdmin('id'), asyncRoute(async (req, res) => {
    const userId = parseInt(req.params.id, 10);
    const preferences = parseJsonArray(req.body.preferences).map(p => String(p).slice(0, 50)).slice(0, 50);
    const [user] = await db.update(users).set({ preferences }).where(eq(users.id, userId)).returning();
    res.json({ message: 'علایق شما با موفقیت ذخیره شد.', data: selfView(user) });
  }));
}
