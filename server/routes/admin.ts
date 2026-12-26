import { Router } from 'express';
import { and, asc, count, desc, eq, or, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { auditLog, chains, credentials, events, sessions, flows, places, settings, tickets, users, vibes } from '../../src/db/schema.ts';
import { existingAccount, renewRecoveryCode } from '../../src/db/accounts.ts';
import { containsNormalized, normalizePersianText } from '../../src/db/persian.ts';
import { audit } from '../lib/audit.ts';
import { cache } from '../lib/cache.ts';
import { readSettings } from '../lib/settings.ts';
import { assertCrawlable, crawl, DEFAULT_CRAWL_URL } from '../lib/crawler.ts';
import { HttpError, route } from '../lib/errors.ts';
import { getJob, startJob } from '../lib/jobs.ts';
import { blockInput, crawlInput, idParam, pageQuery, roleInput, settingInput } from '../lib/validation.ts';
import { currentUser, requireRole } from '../middleware/auth.ts';
import { metrics } from '../middleware/metrics.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';


export const adminRouter = Router();
// The guard is on the whole prefix, so a new admin route cannot be left open by mistake.
adminRouter.use(['/admin', '/jobs', '/crawler', '/health/metrics'], requireRole('ADMIN'));

const crawlLimiter = createRateLimiter(10);

adminRouter.get('/health/metrics', (_req, res) => {
  const mem = process.memoryUsage();
  const mb = (bytes: number) => Math.round(bytes / 1024 / 1024);
  const { hits, misses } = cache.stats;
  res.json({
    status: 'ok',
    uptimeSeconds: Math.floor((Date.now() - metrics.startTime) / 1000),
    metrics: {
      totalRequests: metrics.totalRequests,
      successfulRequests: metrics.successfulRequests,
      failedRequests: metrics.failedRequests,
      averageLatencyMs: metrics.totalRequests ? Math.round(metrics.totalLatencyMs / metrics.totalRequests) : 0,
    },
    cache: { activeKeys: cache.size, hits, misses, hitRateRatio: hits + misses ? (hits / (hits + misses)).toFixed(2) : 0 },
    memoryUsage: { rssMb: mb(mem.rss), heapTotalMb: mb(mem.heapTotal), heapUsedMb: mb(mem.heapUsed) },
  });
});

adminRouter.get('/admin/cache', (_req, res) => {
  res.json({ data: { stats: cache.stats, activeKeys: cache.entries() } });
});
adminRouter.delete('/admin/cache', (_req, res) => {
  cache.clear();
  res.json({ success: true, message: 'کش سیستم با موفقیت پاکسازی شد.' });
});

adminRouter.get('/admin/stats', route(async (_req, res) => {
  let data = cache.get('admin_stats');
  if (!data) {
    const [[u], [e], [t], revenue] = await Promise.all([
      db.select({ total: count() }).from(users).where(existingAccount()),
      db.select({ total: count() }).from(events),
      db.select({ total: count() }).from(tickets).where(eq(tickets.paymentStatus, 'PAID')),
      // Amounts in different currencies cannot be added up.
      db.select({ currency: sql<string>`coalesce(${events.currency}, 'IRT')`.as('currency'), revenue: sql<number>`sum(${tickets.amount})`.mapWith(Number) })
        .from(tickets).innerJoin(events, eq(tickets.eventId, events.id)).where(eq(tickets.paymentStatus, 'PAID')).groupBy(sql`1`),
    ]);
    data = {
      totalUsers: u.total, totalEvents: e.total, totalTickets: t.total,
      totalRevenue: revenue.find((r) => r.currency === 'IRT')?.revenue ?? 0,
      foreignRevenue: revenue.filter((r) => r.currency !== 'IRT' && r.revenue > 0),
    };
    cache.set('admin_stats', data, 10_000);
  }
  res.json({ data });
}));

adminRouter.get('/admin/settings', route(async (_req, res) => {
  res.json({ data: await readSettings() });
}));
adminRouter.put('/admin/settings', route(async (req, res) => {
  const { key, value } = settingInput.parse(req.body);
  await db.insert(settings).values({ key, value })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
  await audit(req, 'settings.update', key, key === 'signup_methods' || key === 'require_approval' ? value : undefined);
  res.json({ success: true, message: 'تنظیمات با موفقیت به روز شد.' });
}));

// Admin lists include drafts. Edits go through the normal PUT routes, which let admins in.
adminRouter.get('/admin/places', route(async (_req, res) => {
  res.json(await db.select().from(places).orderBy(asc(places.id)));
}));
adminRouter.get('/admin/chains', route(async (_req, res) => {
  res.json(await db.select().from(chains).orderBy(asc(chains.id)));
}));
adminRouter.get('/admin/vibes', route(async (_req, res) => {
  res.json(await db.select().from(vibes).orderBy(asc(vibes.id)));
}));
adminRouter.get('/admin/flows', route(async (_req, res) => {
  res.json(await db.select().from(flows).orderBy(asc(flows.id)));
}));

const PAGE_SIZE = 50;

adminRouter.get('/admin/events', route(async (req, res) => {
  const { q, page } = pageQuery.parse(req.query);
  const where = q ? or(containsNormalized(events.title, normalizePersianText(q)), containsNormalized(users.name, normalizePersianText(q))) : undefined;
  const [rows, [{ total }]] = await Promise.all([
    db.select({ event: events, organizerName: users.name }).from(events)
      .leftJoin(users, eq(events.organizerId, users.id)).where(where)
      .orderBy(desc(events.id)).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
    db.select({ total: count() }).from(events).leftJoin(users, eq(events.organizerId, users.id)).where(where),
  ]);
  res.json({ data: rows.map((r) => ({ ...r.event, organizerName: r.organizerName })), total, pageSize: PAGE_SIZE });
}));

adminRouter.get('/admin/users', route(async (req, res) => {
  const { q, page } = pageQuery.parse(req.query);
  const text = normalizePersianText(q);
  // A number typed as 0912… is stored as +98912….
  const phone = text.replace(/^0(?=9)/, '');
  const where = and(existingAccount(), q
    ? or(...[users.name, users.email, credentials.identifier].map((c) => containsNormalized(c, text)), containsNormalized(users.phone, phone))
    : undefined);
  const [rows, [{ total }]] = await Promise.all([
    db.select({ user: users, method: credentials.method, identifier: credentials.identifier }).from(users)
      .leftJoin(credentials, eq(credentials.userId, users.id)).where(where)
      .orderBy(desc(users.id)).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
    db.select({ total: count() }).from(users).leftJoin(credentials, eq(credentials.userId, users.id)).where(where),
  ]);
  res.json({ data: rows.map((r) => ({ ...r.user, signIn: r.method ? { method: r.method, identifier: r.identifier } : null })), total, pageSize: PAGE_SIZE });
}));

adminRouter.put('/admin/users/:id/block', route(async (req, res) => {
  const id = idParam(req);
  const { blocked } = blockInput.parse(req.body);
  if (id === currentUser(req).id) throw new HttpError(400, 'نمی‌توانید حساب خودتان را مسدود کنید.');
  const [updated] = await db.update(users).set({ blockedAt: blocked ? new Date() : null }).where(eq(users.id, id)).returning({ id: users.id });
  if (!updated) throw new HttpError(404, 'کاربر یافت نشد.');
  if (blocked) await db.delete(sessions).where(eq(sessions.userId, id));
  await audit(req, blocked ? 'user.block' : 'user.unblock', id);
  cache.invalidate('leaderboard');
  res.json({ success: true });
}));

// There is no e-mail or SMS service to send this with: the admin passes it on.
adminRouter.post('/admin/users/:id/recovery-code', route(async (req, res) => {
  const id = idParam(req);
  const recoveryCode = await renewRecoveryCode(id);
  if (!recoveryCode) throw new HttpError(409, 'این کاربر با گوگل وارد می‌شود و رمز عبور ندارد.');
  await audit(req, 'user.recovery-code', id);
  res.json({ data: { recoveryCode } });
}));

adminRouter.get('/admin/audit', route(async (_req, res) => {
  const rows = await db.select({ log: auditLog, actorName: users.name }).from(auditLog)
    .leftJoin(users, eq(auditLog.actorId, users.id)).orderBy(desc(auditLog.id)).limit(100);
  res.json({ data: rows.map((r) => ({ ...r.log, actorName: r.actorName })) });
}));

adminRouter.put('/admin/users/:id/role', route(async (req, res) => {
  const id = idParam(req);
  const { role } = roleInput.parse(req.body);
  if (id === currentUser(req).id && role !== 'ADMIN') {
    throw new HttpError(400, 'نمی‌توانید دسترسی مدیریت خودتان را حذف کنید.');
  }
  const [updated] = await db.update(users).set({ role }).where(eq(users.id, id)).returning({ id: users.id });
  if (!updated) throw new HttpError(404, 'کاربر یافت نشد.');
  await audit(req, 'user.role', id, { role });
  res.json({ success: true, message: 'نقش کاربر با موفقیت تغییر کرد.' });
}));

const crawlMessage = ({ found, created }: Awaited<ReturnType<typeof crawl>>) => (found
  ? `${found} رویداد در صفحه پیدا شد و ${created.length} مورد جدید ثبت شد.`
  : 'در این صفحه رویداد قابل خواندنی پیدا نشد.');

adminRouter.post('/jobs/crawler', crawlLimiter, route(async (req, res) => {
  const url = assertCrawlable(crawlInput.parse(req.body).url || DEFAULT_CRAWL_URL);
  const organizerId = currentUser(req).id;
  const job = startJob('CRAWLER', async (j) => {
    const result = await crawl(url, organizerId, (percent) => { j.progress = percent; });
    return { message: crawlMessage(result), eventsCount: result.created.length };
  });
  res.status(202).json({ message: 'فرآیند خزشگر در پس‌زمینه شروع شد.', jobId: job.id, statusUrl: `/api/jobs/${job.id}` });
}));
adminRouter.get('/jobs/:id', (req, res) => {
  const job = getJob(req.params.id);
  if (!job) throw new HttpError(404, 'کار یافت نشد');
  res.json({ data: job });
});

adminRouter.post('/crawler/run', crawlLimiter, route(async (req, res) => {
  const url = assertCrawlable(crawlInput.parse(req.body).url || DEFAULT_CRAWL_URL);
  const result = await crawl(url, currentUser(req).id);
  res.json({ message: crawlMessage(result), data: result.created });
}));
