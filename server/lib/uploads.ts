import { randomUUID } from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import express, { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { config } from '../config.ts';
import { requireAuth } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { HttpError, route } from './errors.ts';

const MAX_BYTES = 8 * 1024 * 1024;

/** Detects the image type from its first bytes; the client's name and MIME type are not trusted. */
export function imageExtension(data: Buffer): string | null {
  if (data.length < 12) return null;
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return '.jpg';
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return '.png';
  if (/^GIF8[79]a/.test(data.toString('latin1', 0, 6))) return '.gif';
  if (data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') return '.webp';
  return null;
}

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_BYTES, files: 1 } });

export const uploadsRouter = Router();
uploadsRouter.post('/upload', requireAuth, createRateLimiter(60), upload.single('file'), route(async (req, res) => {
  if (!req.file) throw new HttpError(400, 'فایلی آپلود نشده است.');
  const ext = imageExtension(req.file.buffer);
  if (!ext) throw new HttpError(415, 'فقط تصویر JPG، PNG، GIF یا WebP قابل آپلود است.');

  await fs.mkdir(config.uploadDir, { recursive: true });
  const name = randomUUID() + ext;
  await fs.writeFile(path.join(config.uploadDir, name), req.file.buffer);
  res.status(201).json({ url: `/uploads/${name}` });
}));

/** Serves uploads. The sandbox also defuses HTML or SVG files stored before uploads were checked. */
export const serveUploads: RequestHandler[] = [
  (_req, res, next) => {
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  },
  express.static(path.resolve(config.uploadDir), { index: false, maxAge: '7d' }),
  (_req, res) => {
    res.sendStatus(404);
  },
];
