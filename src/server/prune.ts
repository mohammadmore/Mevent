import { sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { trimLoginCodes } from '../lib/sms.ts';

// Rows nobody needs after a while. Orders, tickets, refunds and points are never removed.

const EVERY_MS = 6 * 3600_000;
let lastRun = 0;

/** Background job. */
export async function pruneOldRecords() {
  if (Date.now() - lastRun < EVERY_MS) return;
  lastRun = Date.now();
  await db.execute(sql`DELETE FROM notifications WHERE created_at < now() - interval '180 days' OR (read_at IS NOT NULL AND created_at < now() - interval '90 days')`);
  await db.execute(sql`DELETE FROM sms_messages WHERE created_at < now() - interval '180 days' AND status <> 'PENDING'`);
  await db.execute(sql`DELETE FROM error_groups WHERE last_seen < now() - interval '90 days'`);
  await db.execute(sql`DELETE FROM audit_log WHERE created_at < now() - interval '2 years'`);
  await trimLoginCodes();
}
