import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { Response } from 'express';
import { and, desc, eq, lt, ne, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { backups } from '../db/schema.ts';
import { putSystemObject, getSystemObject, deleteSystemObject, storageMode, UPLOAD_DIR } from './storage.ts';
import { tehranParts } from './time.ts';

// Daily database backups with pg_dump (custom format, compressed). The dump is kept on this
// server and, when object storage is configured, copied there too (off the server, so a lost
// disk does not lose the backups). Old backups are removed after BACKUP_KEEP_DAYS.
// Uploaded files that live on this server (no object storage) are packed once a week as a .tar.
// Restore: pg_restore --clean --no-owner -d <database> mevent-<time>.dump

export const backupsEnabled = process.env.BACKUP_ENABLED !== 'false';
const BACKUP_DIR = process.env.BACKUP_DIR || path.join(process.cwd(), 'backups');
const KEEP_DAYS = Math.max(1, Number(process.env.BACKUP_KEEP_DAYS) || 14);
/** Tehran hour after which the day's backup runs (default 3 a.m.). */
const BACKUP_HOUR = Math.min(23, Math.max(0, Number(process.env.BACKUP_HOUR ?? 3)));
const FILE_NAME = /^mevent-(?:files-)?[0-9T-]+\.(?:dump|tar)$/;
/** Weekly copy of the uploads folder; the last two are kept. */
const filesEnabled = process.env.BACKUP_UPLOADS !== 'false' && storageMode === 'local';
const KEEP_FILES = 2;

function run(command: string, args: string[], missing: string, env = process.env, okCodes = [0]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', d => { if (stderr.length < 2000) stderr += d; });
    child.on('error', err => reject(new Error((err as any).code === 'ENOENT' ? missing : err.message)));
    child.on('close', code => (okCodes.includes(code ?? -1) ? resolve() : reject(new Error(stderr.trim().slice(0, 500) || `${command} exited with ${code}`))));
  });
}

function pgDump(file: string): Promise<void> {
  return run(process.env.PG_DUMP_PATH || 'pg_dump', ['--format=custom', '--no-owner', '--no-acl', '--file', file], 'pg_dump پیدا نشد؛ بسته postgresql-client را روی سرور نصب کنید.', {
    ...process.env,
    PGHOST: process.env.SQL_HOST || process.env.PGHOST || '',
    PGPORT: process.env.PGPORT || '5432',
    PGUSER: process.env.SQL_ADMIN_USER || process.env.SQL_USER || '',
    PGPASSWORD: process.env.SQL_ADMIN_USER ? process.env.SQL_ADMIN_PASSWORD || '' : process.env.SQL_PASSWORD || '',
    PGDATABASE: process.env.SQL_DB_NAME || '',
  });
}

async function packUploads(file: string) {
  const { bavail, bsize } = await fs.promises.statfs(BACKUP_DIR);
  let needed = 0;
  for (const dir of [UPLOAD_DIR, path.join(UPLOAD_DIR, 'private')]) {
    for (const entry of await fs.promises.readdir(dir, { withFileTypes: true })) {
      if (entry.isFile()) needed += (await fs.promises.stat(path.join(dir, entry.name))).size;
    }
  }
  if (needed * 1.5 > bavail * bsize) throw new Error('فضای خالی دیسک برای پشتیبان فایل‌ها کافی نیست.');
  // Exit code 1 only means that a file changed while it was read.
  await run('tar', ['-cf', file, '--exclude=.pending', '-C', path.dirname(UPLOAD_DIR), path.basename(UPLOAD_DIR)], 'دستور tar روی سرور پیدا نشد.', process.env, [0, 1]);
}

/**
 * Takes a backup now. A scheduled backup runs at most once per Tehran day across all instances
 * (the day column is unique); returns null when another instance already took it. One that failed is
 * tried again after an hour, one that never finished (the server stopped) after two.
 */
export async function runBackup(kind: 'SCHEDULED' | 'MANUAL' | 'FILES') {
  const p = tehranParts(new Date());
  const day = kind === 'SCHEDULED' ? `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`
    : kind === 'FILES' ? `files-week-${Math.floor(Date.now() / (7 * 86400_000))}` : null;
  const [row] = await db.insert(backups).values({ kind, day }).onConflictDoUpdate({
    target: backups.day,
    set: { status: 'RUNNING', error: null, startedAt: new Date(), finishedAt: null },
    setWhere: or(
      and(eq(backups.status, 'FAILED'), lt(backups.finishedAt, new Date(Date.now() - 3600_000))),
      and(eq(backups.status, 'RUNNING'), lt(backups.startedAt, new Date(Date.now() - 2 * 3600_000))),
    ),
  }).returning();
  if (!row) return null;

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').replace(/Z$/, '');
  const fileName = kind === 'FILES' ? `mevent-files-${stamp}.tar` : `mevent-${stamp}.dump`;
  const file = path.join(BACKUP_DIR, fileName);
  try {
    await fs.promises.mkdir(BACKUP_DIR, { recursive: true, mode: 0o700 });
    await (kind === 'FILES' ? packUploads(file) : pgDump(file));
    await fs.promises.chmod(file, 0o600);
    const { size } = await fs.promises.stat(file);
    const offsite = await putSystemObject(`backups/${fileName}`, file);
    const [done] = await db.update(backups).set({
      status: 'DONE', fileName, sizeBytes: Math.min(size, 2_147_483_647), finishedAt: new Date(),
      location: offsite ? storageMode : 'local',
      error: !offsite && storageMode !== 'local' ? 'فضای ذخیره‌سازی در دسترس نبود؛ فقط نسخه روی سرور موجود است.' : null,
    }).where(eq(backups.id, row.id)).returning();
    await pruneBackups();
    return done;
  } catch (err: any) {
    await fs.promises.unlink(file).catch(() => {});
    const [failed] = await db.update(backups).set({ status: 'FAILED', error: String(err?.message || err).slice(0, 500), finishedAt: new Date() })
      .where(eq(backups.id, row.id)).returning();
    throw Object.assign(new Error(`backup failed: ${failed.error}`), { backup: failed });
  }
}

/** Background job: the day's backup once the configured hour has passed. */
export async function scheduledBackup() {
  if (!backupsEnabled || tehranParts(new Date()).hour < BACKUP_HOUR) return;
  // A failure is recorded with the backup itself and retried; the admins hear about it once a day.
  const failures: unknown[] = [];
  await runBackup('SCHEDULED').catch(err => failures.push(err));
  if (filesEnabled) await runBackup('FILES').catch(err => failures.push(err));
  if (failures.length) throw failures[0];
}

async function pruneBackups() {
  const cutoff = new Date(Date.now() - KEEP_DAYS * 86400_000);
  const old = await db.select().from(backups).where(and(lt(backups.startedAt, cutoff), eq(backups.status, 'DONE'), ne(backups.kind, 'FILES')));
  old.push(...await db.select().from(backups).where(and(eq(backups.kind, 'FILES'), eq(backups.status, 'DONE'))).orderBy(desc(backups.id)).offset(KEEP_FILES));
  for (const b of old) {
    if (!b.fileName) continue;
    await fs.promises.unlink(path.join(BACKUP_DIR, b.fileName)).catch(() => {});
    if (b.location !== 'local') await deleteSystemObject(`backups/${b.fileName}`).catch(() => {});
    await db.update(backups).set({ status: 'EXPIRED' }).where(eq(backups.id, b.id));
  }
}

/** Streams a backup file to an admin (local copy first, then object storage). */
export async function sendBackup(id: number, res: Response) {
  const [b] = await db.select().from(backups).where(eq(backups.id, id));
  if (!b || b.status !== 'DONE' || !b.fileName || !FILE_NAME.test(b.fileName)) { res.status(404).json({ error: 'نسخه پشتیبان یافت نشد' }); return; }
  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="${b.fileName}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  const local = path.join(BACKUP_DIR, b.fileName);
  if (b.sizeBytes && b.sizeBytes < 2_147_483_647) res.setHeader('Content-Length', b.sizeBytes);
  if (fs.existsSync(local)) { fs.createReadStream(local).pipe(res); return; }
  const stream = b.location !== 'local' ? await getSystemObject(`backups/${b.fileName}`).catch(() => null) : null;
  if (!stream) { res.removeHeader('Content-Disposition'); res.removeHeader('Content-Length'); res.status(404).json({ error: 'فایل این نسخه در دسترس نیست' }); return; }
  stream.pipe(res);
}
