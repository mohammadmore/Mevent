import fs from 'fs';
import path from 'path';
import http from 'http';
import https from 'https';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { Response } from 'express';
import { AwsClient } from 'aws4fetch';
import { registerDependency, httpProbe, isUp, reportFailure, reportSuccess } from './dependencies.ts';

// Uploaded images. Served from /uploads/<name> whatever the backend:
//
//   S3_ENDPOINT + S3_BUCKET + S3_ACCESS_KEY + S3_SECRET_KEY
//       any S3-compatible object storage (ArvanCloud, MinIO, ...). Recommended in production.
//   otherwise
//       the local disk (development, or a single server with a persistent volume).
//
// Plan B: when the object storage cannot be reached, the file is kept on the local disk and
// queued; a background job copies queued files to the bucket once it is reachable again.

// Kept outside public/ so user uploads are never copied into the client build.
export const UPLOAD_DIR = path.join(process.cwd(), 'uploads');
const PENDING_DIR = path.join(UPLOAD_DIR, '.pending');
// Files uploaded by earlier versions live here and are still served.
const LEGACY_UPLOAD_DIR = path.join(process.cwd(), 'public/uploads');
const PREFIX = 'uploads/';
const SAFE_NAME = /^[a-f0-9-]{36}\.(jpg|png|webp|gif)$/;
// Private files (identity documents): "<userId>-<uuid>.<ext>", stored under private/ and served
// only through an authorised route, never through /uploads.
export const PRIVATE_NAME = /^\d+-[a-f0-9-]{36}\.(jpg|png|webp|pdf)$/;
const CONTENT_TYPES: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', pdf: 'application/pdf' };
const PRIVATE_DIR = path.join(UPLOAD_DIR, 'private');
/** Storage key (relative to the uploads prefix) of a file; private files live under private/. */
const keyOf = (name: string, isPrivate: boolean) => (isPrivate ? `private/${name}` : name);
const validKey = (key: string) => SAFE_NAME.test(key) || (key.startsWith('private/') && PRIVATE_NAME.test(key.slice(8)));
const DEP = 'storage';

interface RemoteStore {
  put(name: string, body: Buffer, contentType: string): Promise<void>;
  /** Sends a file of any size without loading it into memory. */
  putFile(name: string, file: string): Promise<void>;
  /** A readable stream, or null when the object does not exist. */
  get(name: string): Promise<Readable | null>;
  delete(name: string): Promise<void>;
}

function s3Store(): RemoteStore {
  const endpoint = process.env.S3_ENDPOINT!.replace(/\/$/, '');
  const bucketName = process.env.S3_BUCKET!;
  const client = new AwsClient({
    accessKeyId: process.env.S3_ACCESS_KEY!,
    secretAccessKey: process.env.S3_SECRET_KEY!,
    service: 's3',
    region: process.env.S3_REGION || 'us-east-1',
  });
  // Path-style (https://host/bucket/key) works with every S3-compatible service.
  const url = (key: string) => `${endpoint}/${encodeURIComponent(bucketName)}/${PREFIX}${key.split('/').map(encodeURIComponent).join('/')}`;
  return {
    async put(name, body, contentType) {
      const res = await client.fetch(url(name), {
        method: 'PUT',
        body,
        headers: { 'Content-Type': contentType, 'Cache-Control': name.startsWith('private/') ? 'private, no-store' : 'public, max-age=31536000, immutable' },
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) throw new Error(`S3 PUT ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`);
    },
    async putFile(name, file) {
      const { size } = await fs.promises.stat(file);
      // A signed address: the length goes in the request and the contents are not part of the signature.
      const signed = await client.sign(`${url(name)}?X-Amz-Expires=3600`, { method: 'PUT', aws: { signQuery: true } });
      await new Promise<void>((resolve, reject) => {
        const target = new URL(signed.url);
        const req = (target.protocol === 'https:' ? https : http).request(target, { method: 'PUT', headers: { 'Content-Length': size }, timeout: 60_000 }, (res) => {
          let text = '';
          res.on('data', d => { if (text.length < 200) text += d; });
          res.on('end', () => (res.statusCode! >= 200 && res.statusCode! < 300 ? resolve() : reject(new Error(`S3 PUT ${res.statusCode}: ${text.slice(0, 200)}`))));
        });
        req.on('timeout', () => req.destroy(new Error('S3 PUT timed out')));
        req.on('error', reject);
        pipeline(fs.createReadStream(file), req).catch(reject);
      });
    },
    async get(name) {
      const res = await client.fetch(url(name), { signal: AbortSignal.timeout(10000) });
      if (res.status === 404 || res.status === 403) { await res.body?.cancel(); return null; }
      if (!res.ok || !res.body) throw new Error(`S3 GET ${res.status}`);
      return Readable.fromWeb(res.body as any);
    },
    async delete(name) {
      const res = await client.fetch(url(name), { method: 'DELETE', signal: AbortSignal.timeout(10000) });
      await res.body?.cancel();
      if (!res.ok && res.status !== 404) throw new Error(`S3 DELETE ${res.status}`);
    },
  };
}

const hasS3 = Boolean(process.env.S3_ENDPOINT && process.env.S3_BUCKET && process.env.S3_ACCESS_KEY && process.env.S3_SECRET_KEY);
export const storageMode: 's3' | 'local' = hasS3 ? 's3' : 'local';

let remotePromise: Promise<RemoteStore> | null = null;
function remote() {
  remotePromise ??= Promise.resolve(s3Store());
  return remotePromise;
}

fs.mkdirSync(PENDING_DIR, { recursive: true });
fs.mkdirSync(PRIVATE_DIR, { recursive: true });

if (storageMode === 's3') {
  registerDependency(DEP, 'فضای ذخیره‌سازی فایل (S3)', httpProbe(`${process.env.S3_ENDPOINT!.replace(/\/$/, '')}/${encodeURIComponent(process.env.S3_BUCKET!)}`), { onRecover: () => { setTimeout(() => syncPendingUploads().catch(() => {}), 0); } });
} else if (process.env.NODE_ENV === 'production') {
  console.warn('No object storage configured (S3_*): uploads stay on this server\'s disk.');
}

async function keepLocally(key: string, buffer: Buffer, queue: boolean) {
  await fs.promises.writeFile(path.join(UPLOAD_DIR, key), buffer);
  if (queue) await fs.promises.writeFile(path.join(PENDING_DIR, encodeURIComponent(key)), '');
}

export function saveUpload(name: string, buffer: Buffer, contentType: string): Promise<void> {
  return saveKey(keyOf(name, false), buffer, contentType);
}

export function savePrivateFile(name: string, buffer: Buffer, contentType: string): Promise<void> {
  if (!PRIVATE_NAME.test(name)) throw new Error('invalid private file name');
  return saveKey(keyOf(name, true), buffer, contentType);
}

async function saveKey(key: string, buffer: Buffer, contentType: string): Promise<void> {
  if (storageMode === 'local') return keepLocally(key, buffer, false);
  if (isUp(DEP)) {
    const started = Date.now();
    try {
      await (await remote()).put(key, buffer, contentType);
      reportSuccess(DEP, Date.now() - started);
      return;
    } catch (err) {
      reportFailure(DEP, err);
      console.warn('Upload to object storage failed; keeping the file locally until it can be copied:', (err as Error)?.message);
    }
  }
  await keepLocally(key, buffer, true);
}

/** Copies files saved locally during an outage to the object storage. Runs as a background job. */
export async function syncPendingUploads() {
  if (storageMode === 'local' || !isUp(DEP)) return;
  const markers = await fs.promises.readdir(PENDING_DIR).catch(() => [] as string[]);
  for (const marker of markers) {
    const key = decodeURIComponent(marker);
    if (!validKey(key)) continue;
    try {
      const buffer = await fs.promises.readFile(path.join(UPLOAD_DIR, key));
      await (await remote()).put(key, buffer, CONTENT_TYPES[key.split('.').pop()!]);
      reportSuccess(DEP);
      await fs.promises.unlink(path.join(PENDING_DIR, marker));
    } catch (err: any) {
      if (err?.code === 'ENOENT') { await fs.promises.unlink(path.join(PENDING_DIR, marker)).catch(() => {}); continue; }
      reportFailure(DEP, err);
      return;
    }
  }
}

export async function sendUpload(name: string, res: Response): Promise<void> {
  if (!SAFE_NAME.test(name)) {
    res.status(404).end();
    return;
  }
  const ext = name.split('.').pop()!;
  const setHeaders = () => {
    res.setHeader('Content-Type', CONTENT_TYPES[ext]);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
  };

  for (const dir of [UPLOAD_DIR, LEGACY_UPLOAD_DIR]) {
    const localPath = path.join(dir, name);
    if (fs.existsSync(localPath)) {
      setHeaders();
      fs.createReadStream(localPath).pipe(res);
      return;
    }
  }
  if (storageMode === 'local') {
    res.status(404).end();
    return;
  }
  // Storage unreachable: answer at once (not cacheable) instead of making the browser wait.
  if (!isUp(DEP)) {
    res.setHeader('Retry-After', '60');
    res.status(503).end();
    return;
  }
  let stream: Readable | null;
  try {
    stream = await (await remote()).get(name);
    reportSuccess(DEP);
  } catch (err) {
    reportFailure(DEP, err);
    res.status(503).end();
    return;
  }
  if (!stream) {
    res.status(404).end();
    return;
  }
  setHeaders();
  stream.on('error', () => { if (!res.headersSent) res.status(500).end(); else res.end(); }).pipe(res);
}

/** Streams a private file; the caller must have checked who may see it. */
export async function sendPrivateFile(name: string, res: Response): Promise<void> {
  if (!PRIVATE_NAME.test(name)) { res.status(404).end(); return; }
  const key = keyOf(name, true);
  const setHeaders = () => {
    res.setHeader('Content-Type', CONTENT_TYPES[name.split('.').pop()!]);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
  };
  const localPath = path.join(UPLOAD_DIR, key);
  if (fs.existsSync(localPath)) { setHeaders(); fs.createReadStream(localPath).pipe(res); return; }
  if (storageMode === 'local') { res.status(404).end(); return; }
  if (!isUp(DEP)) { res.setHeader('Retry-After', '60'); res.status(503).end(); return; }
  try {
    const stream = await (await remote()).get(key);
    reportSuccess(DEP);
    if (!stream) { res.status(404).end(); return; }
    setHeaders();
    stream.on('error', () => res.end()).pipe(res);
  } catch (err) {
    reportFailure(DEP, err);
    res.status(503).end();
  }
}

/** Removes an uploaded picture from wherever it is kept. */
export async function deleteUpload(name: string): Promise<void> {
  if (!SAFE_NAME.test(name)) return;
  await fs.promises.rm(path.join(UPLOAD_DIR, name), { force: true });
  await fs.promises.rm(path.join(PENDING_DIR, encodeURIComponent(name)), { force: true });
  if (storageMode === 's3') await (await remote()).delete(name);
}

/** Removes a private file from wherever it is kept. */
export async function deletePrivateFile(name: string): Promise<void> {
  if (!PRIVATE_NAME.test(name)) return;
  const key = keyOf(name, true);
  await fs.promises.rm(path.join(UPLOAD_DIR, key), { force: true });
  await fs.promises.rm(path.join(PENDING_DIR, encodeURIComponent(key)), { force: true });
  if (storageMode === 's3') await (await remote()).delete(key);
}

// ---------------- system objects (database backups) ----------------
// Kept under backups/ in the object storage; never served to browsers except through the admin route.

const BACKUP_KEY = /^backups\/[A-Za-z0-9._-]{1,100}$/;

/** Uploads a system file; returns false when there is no object storage (or it is down). */
export async function putSystemObject(key: string, file: string): Promise<boolean> {
  if (!BACKUP_KEY.test(key)) throw new Error('invalid key');
  if (storageMode === 'local' || !isUp(DEP)) return false;
  try {
    await (await remote()).putFile(key, file);
    reportSuccess(DEP);
    return true;
  } catch (err) {
    reportFailure(DEP, err);
    return false;
  }
}

export async function getSystemObject(key: string): Promise<Readable | null> {
  if (!BACKUP_KEY.test(key) || storageMode === 'local') return null;
  return (await remote()).get(key);
}

export async function deleteSystemObject(key: string): Promise<void> {
  if (!BACKUP_KEY.test(key) || storageMode === 'local') return;
  await (await remote()).delete(key);
}
