import { and, eq, gt, isNull, lt, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { uploads } from '../db/schema.ts';
import { deletePrivateFile, deleteUpload } from '../lib/storage.ts';

// Who uploaded what: a daily share per person, and removal of files that nothing refers to (a form
// that was never sent, a picture that was replaced, a rejected identity document).

const DAILY_FILES = 150;
const DAILY_BYTES = 200 * 1024 * 1024;
const FACTOR: Record<string, number> = { USER: 1, ORGANIZER: 3, ADMIN: 10 };
/** A file nobody uses is kept this long: its form may still be open. */
const GRACE_HOURS = 48;
const RECHECK_DAYS = 7;
/** Documents of a rejected request are kept this long, in case the person asks about it. */
const REJECTED_DAYS = 30;

/** Why this person cannot upload now, or null. */
export async function uploadRefusal(user: { id: number; role: string }, size: number): Promise<string | null> {
  const [today] = await db.select({ files: sql<number>`count(*)::int`, bytes: sql<number>`coalesce(sum(${uploads.size}), 0)::float8` }).from(uploads)
    .where(and(eq(uploads.userId, user.id), gt(uploads.createdAt, new Date(Date.now() - 86400_000))));
  const factor = FACTOR[user.role] ?? 1;
  return Number(today.files) >= DAILY_FILES * factor || Number(today.bytes) + size > DAILY_BYTES * factor
    ? 'سهم بارگذاری امروز شما پر شده است؛ فردا دوباره تلاش کنید.' : null;
}

export async function recordUpload(name: string, userId: number, size: number, isPrivate = false) {
  await db.insert(uploads).values({ name, userId, size, isPrivate });
}

/** Everywhere a picture's address can be stored. */
const PUBLIC_PLACES: [table: string, columns: string[]][] = [
  ['events', ['image_url', 'gallery_urls', 'description', 'advanced_details']],
  ['places', ['image_url', 'gallery_urls', 'advanced_details']],
  ['vibes', ['image_urls', 'advanced_details']],
  ['chains', ['cover_image']],
  ['flows', ['cover_image']],
  ['hubs', ['image_url']],
  ['users', ['cover_image', 'advanced_details']],
  ['settings', ['value']],
  ['trips', ['data']],
];

async function inUse(name: string, isPrivate: boolean) {
  const places: [string, string[]][] = isPrivate ? [['users', ['kyc_data']]] : PUBLIC_PLACES;
  const checks = places.map(([table, columns]) => sql`EXISTS (SELECT 1 FROM ${sql.identifier(table)} WHERE ${sql.join(columns.map(c => sql`strpos(${sql.identifier(c)}::text, ${name}) > 0`), sql` OR `)})`);
  const result: any = await db.execute(sql`SELECT (${sql.join(checks, sql` OR `)}) AS used`);
  return Boolean(result.rows[0].used);
}

async function removeFile(name: string, isPrivate: boolean) {
  await (isPrivate ? deletePrivateFile(name) : deleteUpload(name));
  await db.delete(uploads).where(eq(uploads.name, name));
}

/** Background job: a few files at a time. */
export async function pruneUploads() {
  await db.execute(sql`UPDATE users SET kyc_data = kyc_data - 'idCardImage' - 'gazetteImage'
    WHERE kyc_status = 'REJECTED' AND kyc_reviewed_at < now() - (${REJECTED_DAYS} || ' days')::interval AND (kyc_data ? 'idCardImage' OR kyc_data ? 'gazetteImage')`);
  const due = await db.select().from(uploads).where(and(
    lt(uploads.createdAt, new Date(Date.now() - GRACE_HOURS * 3600_000)),
    or(isNull(uploads.checkedAt), lt(uploads.checkedAt, new Date(Date.now() - RECHECK_DAYS * 86400_000))),
  )).orderBy(uploads.createdAt).limit(50);
  for (const file of due) {
    if (await inUse(file.name, file.isPrivate)) {
      await db.update(uploads).set({ checkedAt: new Date() }).where(eq(uploads.name, file.name));
    } else {
      await removeFile(file.name, file.isPrivate);
    }
  }
}

/** Removes identity documents a person uploaded, except the ones named (the request being sent now). */
export async function removeDocuments(userId: number, keep: string[] = [], referenced: unknown[] = []) {
  const rows = await db.select({ name: uploads.name }).from(uploads).where(and(eq(uploads.userId, userId), eq(uploads.isPrivate, true)));
  const names = new Set([...rows.map(r => r.name), ...referenced.filter((v): v is string => typeof v === 'string' && v.startsWith(`${userId}-`))]);
  for (const name of names) {
    if (keep.includes(name)) continue;
    await removeFile(name, true).catch(err => console.error('identity document was not deleted:', name, err?.message));
  }
}

/** The identity documents named in a KYC submission. */
export const documentsIn = (kycData: unknown) => Object.values((kycData as Record<string, unknown> | null) || {});
