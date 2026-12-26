import express from 'express';
import path from 'path';
import fs from 'fs';

import { dbReady } from './src/db/index';
import { createApp } from './src/server/app';
import { asyncRoute, publicBaseUrl } from './src/server/infra';
import { syncPendingUploads } from './src/lib/storage';
import { startBackgroundJobs } from './src/lib/notifications';
import { startDependencyProbes } from './src/lib/dependencies';
import { flushSmsOutbox } from './src/lib/smsOutbox';
import { installMonitoring } from './src/lib/monitoring';
import { BASE_PATH, prepareIndexHtml } from './src/server/basePath';
import { scheduledBackup } from './src/lib/backups';
import { pruneSharedStore } from './src/lib/sharedStore';
import { injectPageMeta } from './src/server/seo';
import { pruneOtpCodes } from './src/server/routes/auth';
import { pruneExpiredSessions } from './src/server/session';
import { expireStaleOrders } from './src/server/routes/commerce';
import { expireTransfers } from './src/server/routes/waitlist';
import { processAllWaitlists } from './src/server/waitlist';

async function startServer() {
  installMonitoring();
  const app = createApp();
  const PORT = parseInt(process.env.PORT || '3000', 10);
  const isProduction = process.env.NODE_ENV === 'production';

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
      const html = await injectPageMeta(template, req.originalUrl.split('?')[0], `${req.protocol}://${req.get('host')}`);
      res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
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
    app.get('*', asyncRoute(async (req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.type('html').send(await injectPageMeta(template, req.path, publicBaseUrl(req)));
    }));
  }

  await dbReady;
  startBackgroundJobs([expireStaleOrders, pruneSharedStore, pruneExpiredSessions, pruneOtpCodes, syncPendingUploads, flushSmsOutbox, processAllWaitlists, expireTransfers, scheduledBackup]);
  startDependencyProbes();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer().catch(console.error);
