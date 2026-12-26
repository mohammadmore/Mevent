import compression from 'compression';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };
import { pool } from '../src/db/index.ts';
import { config } from './config.ts';
import { errorHandler, HttpError } from './lib/errors.ts';
import { serveUploads, uploadsRouter } from './lib/uploads.ts';
import { authenticate, verifyFirebaseToken, type TokenVerifier } from './middleware/auth.ts';
import { metricsMiddleware } from './middleware/metrics.ts';
import { createRateLimiter } from './middleware/rateLimit.ts';
import { adminRouter } from './routes/admin.ts';
import { planningRouter } from './routes/planning.ts';
import { accountRouter, localAuthRouter } from './routes/auth.ts';
import { catalogRouter } from './routes/catalog.ts';
import { eventsRouter } from './routes/events.ts';
import { authSyncRouter, usersRouter } from './routes/users.ts';

const contentSecurityPolicy = {
  directives: {
    defaultSrc: ["'self'"],
    // Google sign-in loads its popup helper from apis.google.com.
    scriptSrc: ["'self'", 'https://apis.google.com'],
    styleSrc: ["'self'", "'unsafe-inline'"],
    fontSrc: ["'self'", 'data:'],
    imgSrc: ["'self'", 'data:', 'blob:', 'https:', 'http:'],
    connectSrc: ["'self'", 'https://*.googleapis.com', `https://${firebaseConfig.authDomain}`],
    frameSrc: [`https://${firebaseConfig.authDomain}`, 'https://www.google.com', 'https://maps.google.com', 'https://www.openstreetmap.org'],
    frameAncestors: config.frameAncestors,
    objectSrc: ["'none'"],
    upgradeInsecureRequests: null,
  },
};

interface AppOptions {
  /** Replaced in tests, which cannot reach Firebase. */
  verifyToken?: TokenVerifier;
}

export function createApp({ verifyToken = verifyFirebaseToken }: AppOptions = {}): Express {
  const app = express();
  app.set('trust proxy', config.trustProxy);
  app.disable('x-powered-by');

  app.use(helmet({
    // Vite's dev server needs inline scripts and websockets.
    contentSecurityPolicy: config.isProduction ? contentSecurityPolicy : false,
    // Framing is limited by frame-ancestors above, which can allow AI Studio's preview.
    xFrameOptions: false,
    // The sign-in popup has to report back to this window.
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    // Map tile servers require a referrer.
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  }));
  app.use(compression());
  // The client is served from the same origin. Other origins must be listed in CORS_ORIGINS.
  if (config.corsOrigins.length) app.use('/api', cors({ origin: config.corsOrigins }));
  if (process.env.NODE_ENV !== 'test') {
    app.use(morgan('combined', { skip: (req) => req.url?.startsWith('/api/health') || req.url?.startsWith('/@') || false }));
  }
  app.use('/uploads', serveUploads);

  const api = express.Router();
  api.use(metricsMiddleware);
  api.get('/health', async (_req, res) => {
    try {
      await pool.query('SELECT 1');
      res.json({ status: 'ok' });
    } catch {
      res.status(503).json({ status: 'database unavailable' });
    }
  });
  api.use(createRateLimiter(300));
  api.use(express.json({ limit: '2mb' }));
  api.use(localAuthRouter, authSyncRouter(verifyToken));
  api.use(authenticate(verifyToken));
  api.use(accountRouter, uploadsRouter, usersRouter, eventsRouter, catalogRouter, planningRouter, adminRouter);
  api.use((_req, _res, next) => next(new HttpError(404, 'مسیر یافت نشد.')));

  app.use('/api', api);
  app.use('/api', errorHandler);
  return app;
}
