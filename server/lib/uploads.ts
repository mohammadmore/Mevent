import { randomUUID } from 'crypto';
import path from 'path';
import express, { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { eq, sql } from 'drizzle-orm';
import sharp from 'sharp';
import { db } from '../../src/db/index.ts';
import { uploads } from '../../src/db/schema.ts';
import { config } from '../config.ts';
import { currentUser, requireAuth } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { HttpError, route } from './errors.ts';

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_SIDE = 1920;

/**
 * Decodes the image and writes a new one. That proves it is an image, whatever
 * its name says, makes it small enough for the database and drops the metadata,
 * which can hold the place where a photo was taken.
 */
async function processImage(data: Buffer): Promise<Buffer | null> {
  try {
    const image = sharp(data, { limitInputPixels: 50_000_000, animated: true });
    const { format, pages = 1 } = await image.metadata();
    if (!['jpeg', 'png', 'gif', 'webp'].includes(format)) return null;
    // `rotate` applies the camera's orientation before the metadata that describes it is lost.
    const upright = pages > 1 ? image : sharp(data, { limitInputPixels: 50_000_000 }).rotate();
    return await upright.resize({ width: MAX_SIDE, height: pages > 1 ? undefined : MAX_SIDE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 }).toBuffer();
  } catch {
    return null;
  }
}

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_BYTES, files: 1 } });

export const uploadsRouter = Router();
uploadsRouter.post('/upload', requireAuth, createRateLimiter(30), upload.single('file'), route(async (req, res) => {
  if (!req.file) throw new HttpError(400, 'فایلی آپلود نشده است.');
  const data = await processImage(req.file.buffer);
  if (!data) throw new HttpError(415, 'فقط تصویر JPG، PNG، GIF یا WebP قابل آپلود است.');
  const name = `${randomUUID()}.webp`;
  await db.insert(uploads).values({ name, data, contentType: 'image/webp', userId: currentUser(req).id });
  res.status(201).json({ url: `/uploads/${name}` });
}));

const fromDatabase = route(async (req, res) => {
  const [file] = await db.select().from(uploads).where(eq(uploads.name, path.basename(req.path)));
  if (!file) return res.sendStatus(404);
  // The name is random and its content never changes.
  res.set({ 'Content-Type': file.contentType, 'Cache-Control': 'public, max-age=31536000, immutable' }).send(file.data);
});

/** Serves uploads. Older ones are files on disk. The sandbox also defuses HTML or SVG among those. */
export const serveUploads: RequestHandler[] = [
  (_req, res, next) => {
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  },
  express.static(path.resolve(config.uploadDir), { index: false, maxAge: '7d' }),
  fromDatabase,
];

/** Deletes images that nothing refers to. A day old, so that a form being filled in keeps its images. */
export async function deleteUnusedUploads(): Promise<number> {
  const used = (columns: string, table: string) => sql.raw(`SELECT 1 FROM ${table} WHERE position(uploads.name IN concat_ws(' ', ${columns})) > 0`);
  const { rowCount } = await db.execute(sql`
    DELETE FROM uploads WHERE created_at < now() - interval '1 day'
      AND NOT EXISTS (${used('image_url, gallery_urls::text, advanced_details::text, description', 'events')})
      AND NOT EXISTS (${used('image_url, gallery_urls::text', 'places')})
      AND NOT EXISTS (${used('image_url', 'hubs')})
      AND NOT EXISTS (${used('cover_image', 'users')})
      AND NOT EXISTS (${used('cover_image', 'chains')})
      AND NOT EXISTS (${used('cover_image', 'flows')})
      AND NOT EXISTS (${used('image_urls::text', 'vibes')})
      AND NOT EXISTS (${used('data::text', 'saved_trips')})`);
  return rowCount ?? 0;
}
