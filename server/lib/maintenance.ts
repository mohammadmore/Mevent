import { sql } from 'drizzle-orm';
import { deleteExpiredSessions } from '../../src/db/accounts.ts';
import { db } from '../../src/db/index.ts';
import { deleteUnusedUploads } from './uploads.ts';

const EVERY_MS = 12 * 60 * 60 * 1000;

async function clean() {
  try {
    await deleteExpiredSessions();
    await deleteUnusedUploads();
    await db.execute(sql`DELETE FROM notifications WHERE created_at < now() - interval '180 days'`);
  } catch (err) {
    console.error('Cleanup failed:', err);
  }
}

/** Deletes expired and unused rows now and twice a day. Safe to run on several servers. */
export function scheduleCleanup() {
  void clean();
  setInterval(clean, EVERY_MS).unref();
}
