import { Router } from 'express';
import { z } from 'zod';
import { and, count, desc, eq, isNull } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { getInteractedEvents, presentEvents, publicUserColumns } from '../../src/db/events.ts';
import { clearInteractionHistory } from '../../src/db/interactions.ts';
import { getUserTickets } from '../../src/db/tickets.ts';
import { deleteAccount, existingAccount, endSession, TOKEN_PREFIX } from '../../src/db/accounts.ts';
import { listNotifications, markRead } from '../../src/db/notifications.ts';
import { findByUid, getOrCreateUser } from '../../src/db/users.ts';
import { savedTrips, users } from '../../src/db/schema.ts';
import { config } from '../config.ts';
import { cache } from '../lib/cache.ts';
import { HttpError, route } from '../lib/errors.ts';
import { readSettings } from '../lib/settings.ts';
import { idParam, preferencesInput, profilePatch, requireChanges, savedTripInput, syncInput } from '../lib/validation.ts';
import { assertNotBlocked, assertOwner, bearerToken, currentUser, isAdmin, requireAuth, type TokenVerifier, type VerifiedToken } from '../middleware/auth.ts';

/** Runs before `authenticate`: on the first sign-in the user is not in the database yet. */
export function authSyncRouter(verifyToken: TokenVerifier): Router {
  const router = Router();
  router.post('/auth/sync', route(async (req, res) => {
    const token = bearerToken(req);
    if (!token) throw new HttpError(401, 'اعتبارسنجی ناموفق بود');
    let claims: VerifiedToken;
    try {
      claims = await verifyToken(token);
    } catch (err) {
      console.error('Auth sync error:', err instanceof Error ? err.message : err);
      throw new HttpError(401, 'توکن نامعتبر است');
    }
    // Identity comes from the verified token only. The body can just name who invited the user.
    const { ref } = syncInput.parse(req.body);
    const email = claims.email ?? null;
    const isConfiguredAdmin = !!email && claims.email_verified === true && config.adminEmails.includes(email.toLowerCase());
    // A Google account counts as signing up with e-mail. The setting limits new accounts only.
    const known = await findByUid(claims.uid);
    if (known) assertNotBlocked(known);
    else if (!isConfiguredAdmin && !(await readSettings()).signup_methods.includes('email')) {
      throw new HttpError(403, 'ثبت‌نام با حساب گوگل (ایمیل) فعال نیست. از روش‌های دیگر استفاده کنید.');
    }
    // An invitation counts only for a verified address: other accounts cost nothing to make.
    const referrer = claims.email_verified ? ref : undefined;
    res.json({ data: await getOrCreateUser(claims.uid, email, claims.name || 'بدون نام', isConfiguredAdmin, referrer) });
  }));
  return router;
}

export const usersRouter = Router();

usersRouter.get('/users/leaderboard', route(async (_req, res) => {
  let data = cache.get('leaderboard');
  if (!data) {
    data = await db.select({ id: users.id, name: users.name, points: users.points })
      .from(users).where(and(existingAccount(), isNull(users.blockedAt))).orderBy(desc(users.points), users.id).limit(10);
    cache.set('leaderboard', data, 10_000);
  }
  res.json({ data });
}));

usersRouter.get('/organizers', route(async (_req, res) => {
  res.json({ data: await db.select(publicUserColumns).from(users).where(and(eq(users.role, 'ORGANIZER'), isNull(users.blockedAt))).orderBy(users.name).limit(1000) });
}));

usersRouter.delete('/users/me', requireAuth, route(async (req, res) => {
  const user = currentUser(req);
  if (user.role === 'ADMIN') throw new HttpError(409, 'حساب مدیر را نمی‌توان حذف کرد. اول نقش آن باید تغییر کند.');
  if (!(await deleteAccount(user.id))) {
    throw new HttpError(409, 'شما رویداد فعال دارید. اول آن را لغو یا حذف کنید، بعد حساب را حذف کنید.');
  }
  const token = bearerToken(req);
  if (token?.startsWith(TOKEN_PREFIX)) await endSession(token);
  cache.clear();
  res.json({ success: true, message: 'حساب و اطلاعات شما حذف شد.' });
}));

usersRouter.get('/notifications', requireAuth, route(async (req, res) => {
  res.json({ data: await listNotifications(currentUser(req).id) });
}));
usersRouter.post('/notifications/read', requireAuth, route(async (req, res) => {
  const { ids } = z.object({ ids: z.array(z.number().int().positive()).max(100) }).parse(req.body);
  if (ids.length) await markRead(currentUser(req).id, ids);
  res.json({ success: true });
}));

const MAX_TRIPS = 50;
usersRouter.get('/trips', requireAuth, route(async (req, res) => {
  res.json({ data: await db.select().from(savedTrips).where(eq(savedTrips.userId, currentUser(req).id)).orderBy(desc(savedTrips.id)) });
}));
usersRouter.post('/trips', requireAuth, route(async (req, res) => {
  const { data } = savedTripInput.parse(req.body);
  const userId = currentUser(req).id;
  const [{ total }] = await db.select({ total: count() }).from(savedTrips).where(eq(savedTrips.userId, userId));
  if (total >= MAX_TRIPS) throw new HttpError(409, 'تعداد برنامه‌های ذخیره‌شده به سقف رسیده است. یکی را حذف کنید.');
  const [trip] = await db.insert(savedTrips).values({ userId, data }).returning();
  res.status(201).json({ data: trip });
}));
usersRouter.delete('/trips/:id', requireAuth, route(async (req, res) => {
  await db.delete(savedTrips).where(and(eq(savedTrips.id, idParam(req)), eq(savedTrips.userId, currentUser(req).id)));
  res.json({ success: true });
}));

usersRouter.delete('/users/me/interactions', requireAuth, route(async (req, res) => {
  await clearInteractionHistory(currentUser(req).id);
  res.json({ success: true, message: 'تاریخچه تعاملات شما پاک شد.' });
}));

// Self-service upgrade. It can only turn a USER into an ORGANIZER.
usersRouter.post('/users/me/organizer', requireAuth, route(async (req, res) => {
  const user = currentUser(req);
  if (user.role !== 'USER') return res.json({ data: user });
  const [data] = await db.update(users).set({ role: 'ORGANIZER' }).where(eq(users.id, user.id)).returning();
  res.json({ data, message: 'حساب شما به برگزارکننده ارتقا یافت.' });
}));

usersRouter.get('/users/:id/tickets', requireAuth, route(async (req, res) => {
  const id = idParam(req);
  assertOwner(req, id);
  res.json({ data: await getUserTickets(id) });
}));

for (const [path, type] of [['saved', 'SAVE'], ['rsvped', 'RSVP']] as const) {
  usersRouter.get(`/users/:id/${path}`, requireAuth, route(async (req, res) => {
    const id = idParam(req);
    assertOwner(req, id);
    res.json({ data: await presentEvents(await getInteractedEvents(id, type)) });
  }));
}

usersRouter.get('/users/:id/profile', route(async (req, res) => {
  const id = idParam(req);
  const canSeePrivate = req.user?.id === id || isAdmin(req);
  const [user] = canSeePrivate
    ? await db.select().from(users).where(eq(users.id, id))
    : await db.select(publicUserColumns).from(users).where(eq(users.id, id));
  if (!user) throw new HttpError(404, 'کاربر یافت نشد.');
  res.json({ data: user });
}));

usersRouter.put('/users/:id/profile', requireAuth, route(async (req, res) => {
  const id = idParam(req);
  assertOwner(req, id);
  const [data] = await db.update(users).set(requireChanges(profilePatch.parse(req.body))).where(eq(users.id, id)).returning();
  if (!data) throw new HttpError(404, 'کاربر یافت نشد.');
  cache.invalidate('leaderboard', 'recommendations', 'nearby');
  res.json({ message: 'پروفایل با موفقیت ذخیره شد.', data });
}));

usersRouter.put('/users/:id/preferences', requireAuth, route(async (req, res) => {
  const id = idParam(req);
  assertOwner(req, id);
  const { preferences } = preferencesInput.parse(req.body);
  const [data] = await db.update(users).set({ preferences }).where(eq(users.id, id)).returning();
  if (!data) throw new HttpError(404, 'کاربر یافت نشد.');
  cache.invalidate('recommendations');
  res.json({ message: 'علایق شما با موفقیت ذخیره شد.', data });
}));
