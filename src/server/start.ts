import express from 'express';
import path from 'path';
import fs from 'fs';
import type { Server } from 'http';

import { createPool, dbReady } from '../db/index';
import { createApp } from './app';
import { asyncRoute, publicBaseUrl } from './infra';
import { syncPendingUploads } from '../lib/storage';
import { startBackgroundJobs } from '../lib/notifications';
import { startDependencyProbes } from '../lib/dependencies';
import { flushSmsOutbox } from '../lib/smsOutbox';
import { captureError, installMonitoring } from '../lib/monitoring';
import { BASE_PATH, prepareIndexHtml } from './basePath';
import { scheduledBackup } from '../lib/backups';
import { pruneSharedStore } from '../lib/sharedStore';
import { injectPageMeta, robotsTxt, sitemapXml } from './seo';
import { pagePolicy } from './csp';
import { pruneUploads } from './uploads';
import { pruneOldRecords } from './prune';
import { pruneOtpCodes } from './routes/auth';
import { pruneExpiredSessions } from './session';
import { expireStaleOrders, settleGatewayOrders } from './routes/commerce';
import { expireTransfers } from './routes/waitlist';
import { processAllWaitlists } from './waitlist';

/** Starts the site; `running` is the server of the setup page, which hands its address over to the site. */
export async function startServer(running?: Server) {
  installMonitoring();
  const app = createApp();
  const PORT = parseInt(process.env.PORT || '3000', 10);
  const isProduction = process.env.NODE_ENV === 'production';

  app.get('/robots.txt', (req, res) => { res.type('text/plain').send(robotsTxt(publicBaseUrl(req))); });
  app.get('/sitemap.xml', asyncRoute(async (req, res) => { res.type('application/xml').send(await sitemapXml(publicBaseUrl(req))); }));

  // The SPA: every non-API path (e.g. /events/12) serves index.html with per-page <meta> tags,
  // so deep links work on refresh and shared links get a proper preview.
  if (!isProduction) {
    if (BASE_PATH) console.warn('BASE_PATH is only supported by the production build; the dev server serves the app at the root.');
    // Loaded only here: the production server never needs Vite (or its build tools) installed.
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'custom' });
    app.use(vite.middlewares);
    app.use('*', asyncRoute(async (req, res) => {
      const template = await vite.transformIndexHtml(req.originalUrl, fs.readFileSync(path.resolve('index.html'), 'utf-8'));
      const { html, status } = await injectPageMeta(template, req.originalUrl.split('?')[0], `${req.protocol}://${req.get('host')}`);
      res.status(status).set({ 'Content-Type': 'text/html' }).end(html);
    }));
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    // Hashed assets never change; the service worker and HTML must always be revalidated.
    app.use('/assets', express.static(path.join(distPath, 'assets'), { immutable: true, maxAge: '1y' }));
    app.use(express.static(distPath, {
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('sw.js') || filePath.endsWith('.webmanifest')) res.setHeader('Cache-Control', 'no-cache');
      },
    }));
    const template = prepareIndexHtml(fs.readFileSync(path.join(distPath, 'index.html'), 'utf-8'));
    const policy = pagePolicy(template);
    app.get('*', asyncRoute(async (req, res) => {
      const { html, status } = await injectPageMeta(template, req.path, publicBaseUrl(req));
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Content-Security-Policy', policy);
      res.status(status).type('html').send(html);
    }));
  }

  // Addresses that cannot be decoded ("/%zz") and failures outside the API: a page, not a stack trace.
  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) return next(err);
    const status = err?.status >= 400 && err.status < 500 ? err.status : 500;
    if (status === 500) {
      console.error('Unhandled page error:', err);
      captureError(err, { source: 'server', path: `${req.method} ${req.path}` });
    }
    res.status(status).type('html').send(`<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>می‌ونت</title>
<body style="font-family:sans-serif;text-align:center;padding:4rem 1rem"><h1>${status === 500 ? 'مشکلی پیش آمد' : 'این نشانی درست نیست'}</h1><p>${status === 500 ? 'چند لحظه دیگر دوباره تلاش کنید.' : 'صفحه‌ای با این نشانی وجود ندارد.'}</p><p><a href="${BASE_PATH}/">صفحه اصلی</a></p></body></html>`);
  });

  await dbReady;
  startBackgroundJobs([expireStaleOrders, settleGatewayOrders, pruneSharedStore, pruneExpiredSessions, pruneOtpCodes, syncPendingUploads, flushSmsOutbox, processAllWaitlists, expireTransfers, pruneUploads, pruneOldRecords, scheduledBackup]);
  startDependencyProbes();

  let server: Server;
  if (running) {
    // Some hosts let a program listen only once, so the open server is reused.
    server = running;
    server.removeAllListeners('request');
    server.on('request', app);
    console.log('Setup finished; the site is running.');
  } else {
    server = app.listen(PORT, '0.0.0.0', () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
    server.on('error', (err) => { console.error('The server could not start:', err.message); process.exit(1); });
  }

  // A restart or a new version: finish what is being answered, then leave.
  let stopping = false;
  const stop = (signal: string) => {
    if (stopping) return;
    stopping = true;
    console.log(`${signal}: finishing open requests, then stopping.`);
    setTimeout(() => process.exit(0), 10_000).unref();
    server.close(() => { createPool().end().catch(() => {}).finally(() => process.exit(0)); });
    server.closeIdleConnections();
  };
  process.on('SIGTERM', () => stop('SIGTERM'));
  process.on('SIGINT', () => stop('SIGINT'));
}
