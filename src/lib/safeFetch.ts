import dns from 'dns/promises';
import http from 'http';
import https from 'https';
import net from 'net';
import zlib from 'zlib';
import type { Readable } from 'stream';

// Guards server-side fetches of user-supplied URLs (crawler) against SSRF:
// only http(s), no credentials in the URL, and no hosts that resolve to
// loopback, private, link-local or otherwise internal addresses. The connection goes to the very
// address that was checked, so a name that resolves differently a moment later changes nothing.

function isPrivateIPv4(ip: string): boolean {
  const [a, b] = ip.split('.').map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

function isPrivateIP(ip: string): boolean {
  if (net.isIPv4(ip)) return isPrivateIPv4(ip);
  // Only ordinary public IPv6 (2000::/3), without the ranges that wrap an IPv4 address (6to4, Teredo).
  const first = parseInt(ip.split(':')[0] || '0', 16);
  return first < 0x2000 || first > 0x3fff || first === 0x2002 || /^2001:0{0,4}:/i.test(ip);
}

async function resolvePublic(rawUrl: string): Promise<{ url: URL; address: string }> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error('آدرس وارد شده معتبر نیست.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('فقط آدرس‌های http و https مجاز هستند.');
  }
  if (url.username || url.password) {
    throw new Error('آدرس نباید شامل نام کاربری یا رمز عبور باشد.');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = net.isIP(host) ? [host] : (await dns.lookup(host, { all: true })).map(a => a.address);
  if (addresses.length === 0 || addresses.some(isPrivateIP)) {
    throw new Error('دسترسی به این آدرس مجاز نیست.');
  }
  return { url, address: addresses[0] };
}

function open(url: URL, address: string, timeoutMs: number): Promise<http.IncomingMessage> {
  return new Promise((resolve, reject) => {
    const family = net.isIP(address);
    const req = (url.protocol === 'https:' ? https : http).get(url, {
      headers: { Accept: 'text/html,application/xhtml+xml,text/calendar,*/*;q=0.5', 'Accept-Encoding': 'gzip, deflate, br', 'User-Agent': 'Mozilla/5.0 (compatible; EventImporter/1.0)' },
      signal: AbortSignal.timeout(timeoutMs),
      // Node asks for one address or for all of them, depending on its version and options.
      lookup: (_host, options: any, callback: any) => (options?.all ? callback(null, [{ address, family }]) : callback(null, address, family)),
    }, resolve);
    req.on('error', err => reject(err.name === 'AbortError' || err.name === 'TimeoutError' ? new Error('این صفحه در زمان مقرر پاسخ نداد.') : err));
  });
}

/** Reads at most `maxBytes` of the (decompressed) body and drops the rest. */
async function readText(res: http.IncomingMessage, maxBytes: number): Promise<string> {
  const encoding = String(res.headers['content-encoding'] || '').toLowerCase();
  const unzip = encoding === 'gzip' || encoding === 'deflate' ? zlib.createUnzip() : encoding === 'br' ? zlib.createBrotliDecompress() : null;
  if (unzip) res.on('error', err => unzip.destroy(err));
  const stream: Readable = unzip ? res.pipe(unzip) : res;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of stream) {
    chunks.push(chunk);
    size += chunk.length;
    if (size >= maxBytes) break;
  }
  res.destroy();
  return Buffer.concat(chunks).subarray(0, maxBytes).toString('utf-8');
}

export async function safeFetchText(rawUrl: string, { maxRedirects = 3, timeoutMs = 15000, maxBytes = 2_000_000 } = {}): Promise<string> {
  let current = rawUrl;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const { url, address } = await resolvePublic(current);
    const res = await open(url, address, timeoutMs);
    const status = res.statusCode || 0;
    if (status >= 300 && status < 400 && res.headers.location) {
      res.destroy();
      current = new URL(res.headers.location, url).toString();
      continue;
    }
    if (status < 200 || status >= 300) {
      res.destroy();
      throw new Error(`دریافت صفحه با خطای ${status} مواجه شد.`);
    }
    return readText(res, maxBytes);
  }
  throw new Error('تعداد ریدایرکت‌ها بیش از حد مجاز است.');
}
