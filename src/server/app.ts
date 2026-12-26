import express, { Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import compression from 'compression';
import cors from 'cors';
import morgan from 'morgan';

import { authenticate } from '../middleware/auth.ts';
import { metricsMiddleware, validateInput, limiters, asyncRoute } from './infra.ts';
import { sendUpload } from '../lib/storage.ts';
import { captureError } from '../lib/monitoring.ts';
import { auditAdminChanges } from './audit.ts';
import { installBasePathPayloads, installBasePathPrefix } from './basePath.ts';
import { registerOpsRoutes } from './routes/ops.ts';
import { registerSupportRoutes } from './routes/support.ts';
import { registerRecommendRoutes } from './routes/recommend.ts';
import { registerTogetherRoutes } from './routes/together.ts';
import { registerAuthRoutes } from './routes/auth.ts';
import { registerAccountRoutes } from './routes/account.ts';
import { registerUserRoutes } from './routes/users.ts';
import { registerDiscoveryRoutes } from './routes/discovery.ts';
import { registerContentRoutes } from './routes/content.ts';
import { registerCommerceRoutes } from './routes/commerce.ts';
import { registerSocialRoutes } from './routes/social.ts';
import { registerAdminRoutes } from './routes/admin.ts';
import { registerPlannerRoutes } from './routes/planner.ts';
import { registerConfigRoutes } from './routes/config.ts';
import { registerKycRoutes } from './routes/kyc.ts';
import { registerCouponRoutes } from './routes/coupons.ts';
import { registerWaitlistRoutes } from './routes/waitlist.ts';

/** The API and uploads, without the website itself (see server.ts) and without background jobs. */
export function createApp() {
  const app = express();

  // Behind a reverse proxy (Cloud Run, nginx, ...) req.ip must come from X-Forwarded-For,
  // otherwise every client shares the proxy's IP and therefore one rate-limit bucket.
  const trustProxy = process.env.TRUST_PROXY ?? '1';
  app.set('trust proxy', /^\d+$/.test(trustProxy) ? parseInt(trustProxy, 10) : trustProxy === 'true' ? true : trustProxy);

  // First of all: a base path (BASE_PATH=/mevent) is removed from incoming URLs.
  installBasePathPrefix(app);

  app.use(helmet({
    // The SPA loads map tiles and remote images from many origins.
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    // The app is embedded in an iframe by AI Studio.
    frameguard: false,
    // Map tile servers (OpenStreetMap) require a Referer header.
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  }));
  app.use(compression());
  // Same-origin by default; set CORS_ORIGINS (comma separated) to allow other front-ends.
  const corsOrigins = (process.env.CORS_ORIGINS || '').split(',').map(o => o.trim()).filter(Boolean);
  if (corsOrigins.length > 0) app.use(cors({ origin: corsOrigins }));
  app.use(morgan('combined', { skip: (req) => req.path.startsWith('/api/health') || req.path.startsWith('/@vite') }));
  app.use(metricsMiddleware);
  app.use(express.json({ limit: '1mb' }));
  installBasePathPayloads(app);

  // Uploaded images (local disk, or S3-compatible storage when S3_* is set).
  app.get('/uploads/:name', asyncRoute(async (req, res) => sendUpload(req.params.name, res)));
  // Nothing else lives under /uploads (private files have their own authorised route).
  app.use('/uploads', (_req, res) => { res.status(404).end(); });

  // API responses depend on the session cookie; a CDN or shared proxy must never cache them.
  app.use('/api', (_req, res, next) => { res.setHeader('Cache-Control', 'private, no-cache'); res.setHeader('Vary', 'Cookie, Authorization'); next(); });
  // Ids are database integers ("1e5", "abc" or 99999999999 are not found rather than a server
  // error or the wrong row); the only string ids, trip and job UUIDs, contain "-".
  app.param(['id', 'userId'], (_req, res, next, value: string) => {
    const bad = /^\d+$/.test(value) ? Number(value) > 2147483647 : !value.includes('-');
    if (bad) return res.status(404).json({ error: 'مورد درخواستی یافت نشد.' });
    next();
  });
  app.use('/api', limiters.default);
  app.use('/api', validateInput);
  app.use('/api', authenticate);
  // Every change an admin makes through /api/admin is written to the audit log.
  app.use('/api/admin', auditAdminChanges);

  registerAuthRoutes(app);
  registerAccountRoutes(app);
  registerUserRoutes(app);
  registerDiscoveryRoutes(app);
  registerContentRoutes(app);
  registerCommerceRoutes(app);
  registerSocialRoutes(app);
  registerAdminRoutes(app);
  registerPlannerRoutes(app);
  registerConfigRoutes(app);
  registerKycRoutes(app);
  registerCouponRoutes(app);
  registerWaitlistRoutes(app);
  registerOpsRoutes(app);
  registerSupportRoutes(app);
  registerRecommendRoutes(app);
  registerTogetherRoutes(app);

  // Unknown API routes must not fall through to the SPA's index.html.
  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'مسیر API یافت نشد' });
  });

  // Malformed JSON bodies and other unexpected errors return JSON instead of an HTML stack trace.
  app.use('/api', (err: any, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(err);
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'بدنه درخواست JSON معتبر نیست' });
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'حجم درخواست بیش از حد مجاز است' });
    console.error('Unhandled API error:', err);
    captureError(err, { source: 'server', path: `${req.method} ${req.path}`, userId: (req as any).dbUser?.id });
    res.status(500).json({ error: 'خطای داخلی سرور' });
  });

  return app;
}
