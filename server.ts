import path from 'path';
import express from 'express';
import { createApp } from './server/app.ts';
import { config } from './server/config.ts';
import { scheduleCleanup } from './server/lib/maintenance.ts';
import { pool } from './src/db/index.ts';
import { runMigrations } from './src/db/migrate.ts';

async function start() {
  if (config.autoMigrate) {
    try {
      await runMigrations();
    } catch (err) {
      console.error('Database migration failed. Fix the connection or permissions, or set AUTO_MIGRATE=false.', err);
      // A half-migrated production server would fail in less obvious ways later.
      if (config.isProduction) process.exit(1);
    }
  }
  if (!config.adminEmails.length) console.warn('ADMIN_EMAILS is not set: no one is promoted to admin on sign-in.');
  if (config.paymentMode === 'mock') console.warn('PAYMENT_MODE=mock: paid tickets are issued WITHOUT charging the buyer.');

  const app = createApp();

  if (config.isProduction) {
    const dist = path.join(process.cwd(), 'dist');
    // The server bundle is built into the same folder and must not be downloadable.
    app.use(/^\/server\.cjs/, (_req, res) => {
      res.sendStatus(404);
    });
    app.use(express.static(dist));
    app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  }

  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${config.port}`);
  });
  scheduleCleanup();

  // The host sends SIGTERM before it replaces the server. Requests in progress may finish.
  const stop = () => {
    server.close(() => {
      void pool.end().finally(() => process.exit(0));
    });
    server.closeIdleConnections();
    setTimeout(() => process.exit(1), 9_000).unref();
  };
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
}

start().catch((err) => {
  console.error(err);
  process.exit(1);
});
