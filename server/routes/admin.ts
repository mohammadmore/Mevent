import { Router } from 'express';
import { asc, count, desc, eq, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { chains, events, flows, places, settings, tickets, users, vibes } from '../../src/db/schema.ts';
import { aiCircuitBreaker } from '../lib/ai.ts';
import { cache } from '../lib/cache.ts';
import { assertCrawlable, crawl, DEFAULT_CRAWL_URL } from '../lib/crawler.ts';
import { HttpError, route } from '../lib/errors.ts';
import { getJob, startJob } from '../lib/jobs.ts';
import { crawlInput, idParam, roleInput, settingInput } from '../lib/validation.ts';
import { currentUser, requireRole } from '../middleware/auth.ts';
import { metrics } from '../middleware/metrics.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { readSettings } from './catalog.ts';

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
      aiRequestsCount: metrics.aiRequestsCount,
      averageLatencyMs: metrics.totalRequests ? Math.round(metrics.totalLatencyMs / metrics.totalRequests) : 0,
    },
    cache: { activeKeys: cache.size, hits, misses, hitRateRatio: hits + misses ? (hits / (hits + misses)).toFixed(2) : 0 },
    circuitBreaker: aiCircuitBreaker.getStats(),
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
    const [[u], [e], [t]] = await Promise.all([
      db.select({ total: count() }).from(users),
      db.select({ total: count() }).from(events),
      db.select({ total: count(), revenue: sql<number>`coalesce(sum(${tickets.amount}), 0)`.mapWith(Number) })
        .from(tickets).where(eq(tickets.paymentStatus, 'PAID')),
    ]);
    data = { totalUsers: u.total, totalEvents: e.total, totalTickets: t.total, totalRevenue: t.revenue };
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

adminRouter.get('/admin/events', route(async (_req, res) => {
  const rows = await db.select({ event: events, organizerName: users.name }).from(events)
    .leftJoin(users, eq(events.organizerId, users.id)).orderBy(desc(events.createdAt)).limit(100);
  res.json({ data: rows.map((r) => ({ ...r.event, organizerName: r.organizerName })) });
}));

adminRouter.get('/admin/users', route(async (_req, res) => {
  res.json({ data: await db.select().from(users).orderBy(desc(users.createdAt)).limit(100) });
}));
adminRouter.put('/admin/users/:id/role', route(async (req, res) => {
  const id = idParam(req);
  const { role } = roleInput.parse(req.body);
  if (id === currentUser(req).id && role !== 'ADMIN') {
    throw new HttpError(400, 'نمی‌توانید دسترسی مدیریت خودتان را حذف کنید.');
  }
  const [updated] = await db.update(users).set({ role }).where(eq(users.id, id)).returning({ id: users.id });
  if (!updated) throw new HttpError(404, 'کاربر یافت نشد.');
  res.json({ success: true, message: 'نقش کاربر با موفقیت تغییر کرد.' });
}));

adminRouter.post('/jobs/crawler', crawlLimiter, route(async (req, res) => {
  const url = assertCrawlable(crawlInput.parse(req.body).url || DEFAULT_CRAWL_URL);
  const organizerId = currentUser(req).id;
  const job = startJob('CRAWLER', async (j) => {
    const created = await crawl(url, organizerId, (percent) => { j.progress = percent; });
    return { message: `تعداد ${created.length} رویداد جدید استخراج و ثبت شد.`, eventsCount: created.length };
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
  const created = await crawl(url, currentUser(req).id);
  res.json({ message: `استخراج با موفقیت انجام شد. ${created.length} رویداد جدید افزوده شد.`, data: created });
}));
