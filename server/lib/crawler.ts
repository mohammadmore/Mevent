import * as cheerio from 'cheerio';
import { z } from 'zod';
import { createCrawledEvent } from '../../src/db/events.ts';
import { normalizePersianText } from '../../src/db/persian.ts';
import { jalaliToGregorian, PERSIAN_MONTHS } from '../../src/lib/jalali.ts';
import { config } from '../config.ts';
import { invalidateEvents } from './cache.ts';
import { HttpError } from './errors.ts';

export const DEFAULT_CRAWL_URL = 'https://calendar.iranfair.com/fa';
const MAX_BYTES = 3 * 1024 * 1024;
const MAX_REDIRECTS = 3;

/**
 * The server fetches this URL itself, so only known event sites are allowed.
 * Otherwise a caller could reach internal services or cloud metadata (SSRF).
 */
export function assertCrawlable(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new HttpError(400, 'نشانی وارد شده معتبر نیست.');
  }
  const allowed = config.crawlerAllowedHosts.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`));
  if (!['http:', 'https:'].includes(url.protocol) || url.port || url.username || url.password || !allowed) {
    throw new HttpError(400, `خزش این سایت مجاز نیست. سایت‌های مجاز: ${config.crawlerAllowedHosts.join('، ')}`);
  }
  return url;
}

/** Follows redirects by hand so that every hop is checked against the allowlist. */
async function fetchPage(start: URL): Promise<string> {
  const signal = AbortSignal.timeout(20_000);
  let url = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await fetch(url, { redirect: 'manual', signal });
    const location = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && location) {
      await res.body?.cancel();
      url = assertCrawlable(new URL(location, url).href);
      continue;
    }
    if (!res.ok || !res.body) throw new HttpError(502, `سایت مقصد پاسخ نامعتبر داد (${res.status}).`);

    const chunks: Uint8Array[] = [];
    let size = 0;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value: chunk } = await reader.read();
      if (done) break;
      size += chunk.length;
      if (size > MAX_BYTES) throw new HttpError(502, 'حجم صفحه مقصد بیش از حد مجاز است.');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString('utf8');
  }
  throw new HttpError(502, 'تعداد تغییر مسیرهای سایت مقصد زیاد است.');
}

const invalidToNull = <T extends z.ZodType>(schema: T) => schema.nullish().catch(null).transform((v) => v ?? null);

/** The page is untrusted: anything that does not fit is dropped, not stored. */
const crawledEvent = z.object({
  title: z.string().trim().min(1).max(300),
  description: invalidToNull(z.string().max(20_000)),
  startTime: invalidToNull(z.coerce.date()),
  endTime: invalidToNull(z.coerce.date()),
  address: invalidToNull(z.string().max(1000)),
  lat: invalidToNull(z.coerce.number().min(-90).max(90)),
  lng: invalidToNull(z.coerce.number().min(-180).max(180)),
  cost: z.number().int().min(0).max(1_000_000_000).catch(0),
  ticketUrl: invalidToNull(z.url({ protocol: /^https?$/ }).max(2000)),
});

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
const first = (value: unknown): unknown => (Array.isArray(value) ? value[0] : value);
const asText = (value: unknown) => (typeof value === 'string' ? cheerio.load(value).text().replace(/\s+/g, ' ').trim() : undefined);

/** Collects schema.org events, however deep the page nests them. */
function collectEvents(node: unknown, found: Json[] = [], depth = 0): Json[] {
  if (depth > 12) return found;
  if (Array.isArray(node)) node.forEach((n) => collectEvents(n, found, depth + 1));
  else if (isObject(node)) {
    const types = [node['@type']].flat();
    if (types.some((t) => typeof t === 'string' && /(Event|Festival)$/.test(t))) found.push(node);
    else Object.values(node).forEach((n) => collectEvents(n, found, depth + 1));
  }
  return found;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const LAST_MINUTE = DAY_MS - 60_000;
const isTehranMidnight = (date: Date) => (date.getTime() + 3.5 * 60 * 60 * 1000) % DAY_MS === 0;

/** schema.org allows a day without a time, and a time without a zone. Both mean Tehran here. */
function schemaDate(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const text = value.trim();
  if (/^\d{4}-\d\d-\d\d$/.test(text)) return `${text}T00:00:00+03:30`;
  return /T\d\d:\d\d(:\d\d(\.\d+)?)?$/.test(text) ? `${text}+03:30` : text;
}

function fromSchemaOrg(event: Json) {
  const location = first(event.location);
  const place = isObject(location) ? location : {};
  const geo = isObject(place.geo) ? place.geo : {};
  const address = isObject(place.address)
    ? [place.address.addressLocality, place.address.streetAddress].filter((v) => typeof v === 'string').join('، ')
    : place.address;
  const offer = first(event.offers);
  const price = isObject(offer) ? Number(offer.price ?? offer.lowPrice ?? 0) : 0;
  return {
    title: asText(event.name),
    description: asText(event.description),
    startTime: schemaDate(event.startDate),
    endTime: schemaDate(event.endDate),
    address: [asText(place.name), asText(address)].filter(Boolean).join('، ') || asText(location),
    lat: geo.latitude,
    lng: geo.longitude,
    // Our prices are in tomans; schema.org has only the rial.
    cost: isObject(offer) && offer.priceCurrency === 'IRR' ? Math.round(price / 10) : price,
    ticketUrl: event.url,
  };
}

const MONTHS = PERSIAN_MONTHS.map(normalizePersianText).join('|');
const NUMERIC_DATE = /(?<!\d)(1[34]\d\d|20\d\d)[/.-](\d{1,2})[/.-](\d{1,2})(?!\d)/;
// «12 دی 1405» and «12 تا 15 دی 1405», which starts on the 12th.
const NAMED_DATE = new RegExp(`(?<!\\d)(\\d{1,2})(?: ?(?:تا|الی|-|–) ?\\d{1,2})? (${MONTHS})(?: ?ماه)? (1[34]\\d\\d)`);

/** The first Persian or Gregorian date in a text, as midnight in Tehran. */
export function findDate(raw: string): Date | null {
  const text = normalizePersianText(raw).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/\s+/g, ' ');
  const numeric = text.match(NUMERIC_DATE);
  const named = numeric ? null : text.match(NAMED_DATE);
  if (!numeric && !named) return null;
  let [year, month, day] = numeric
    ? numeric.slice(1).map(Number)
    : [Number(named![3]), MONTHS.split('|').indexOf(named![2]) + 1, Number(named![1])];
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  if (year < 1500) [year, month, day] = jalaliToGregorian(year, month, day);
  const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T00:00:00+03:30`;
  const date = new Date(iso);
  return isNaN(date.getTime()) ? null : date;
}

/** For pages without schema.org data: the smallest rows and cards that have both a name and a date. */
function fromMarkup($: cheerio.CheerioAPI, base: URL) {
  const candidates = 'tr, li, article, [class*="event" i], [class*="card" i], [class*="item" i]';
  return $(candidates).toArray().flatMap((element) => {
    const node = $(element);
    // Cells need a space between them, or «تهران1405/10/12» would run together.
    const read = (el: typeof node) => el.find('*').addBack().contents().toArray()
      .flatMap((n) => (n.type === 'text' ? [n.data] : [])).join(' ').replace(/\s+/g, ' ').trim();
    const startTime = findDate(read(node));
    if (!startTime || node.find(candidates).toArray().some((inner) => findDate(read($(inner))))) return [];
    const names = node.find('h1, h2, h3, h4, h5, h6, a, strong, b, [class*="title" i], td').toArray()
      .map((el) => read($(el))).filter((t) => t.length >= 4 && /\p{L}/u.test(t) && !findDate(t));
    if (!names.length) return [];
    const href = node.find('a[href]').first().attr('href') ?? (node.is('a') ? node.attr('href') : undefined);
    const link = href && URL.canParse(href, base) ? new URL(href, base).href : undefined;
    return [{ title: names[0], startTime, ticketUrl: link }];
  });
}

/** Reads the events that a page lists. Without a match the result is empty; nothing is guessed. */
export function extractEvents(html: string, base: URL, now = new Date()) {
  const $ = cheerio.load(html);
  const structured = $('script[type="application/ld+json"]').toArray().flatMap((el) => {
    try {
      return collectEvents(JSON.parse($(el).text()));
    } catch {
      return []; // one broken block should not hide the others
    }
  }).map(fromSchemaOrg);
  $('script, style, noscript, nav, footer').remove();

  const yesterday = now.getTime() - DAY_MS;
  const seen = new Set<string>();
  return (structured.length ? structured : fromMarkup($, base))
    .map((e) => crawledEvent.safeParse(e)).filter((r) => r.success).map((r) => r.data)
    // When only the day is known, the event lasts until the end of its last day.
    .map((e) => {
      const lastDay = e.endTime ?? e.startTime;
      return lastDay && isTehranMidnight(lastDay) ? { ...e, endTime: new Date(lastDay.getTime() + LAST_MINUTE) } : e;
    })
    .filter((e) => {
      const ends = e.endTime ?? e.startTime;
      const key = `${e.title} ${e.startTime?.getTime()}`;
      if ((ends && ends.getTime() < yesterday) || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 200);
}

/** Fetches a page and stores the events on it that we do not have yet. */
export async function crawl(url: URL, organizerId: number, onProgress: (percent: number) => void = () => {}) {
  onProgress(20);
  const found = extractEvents(await fetchPage(url), url);

  onProgress(60);
  const created = [];
  for (const event of found) {
    const row = await createCrawledEvent({ ...event, ticketUrl: event.ticketUrl ?? url.href, tags: ['#نمایشگاه', '#خزشگر'], organizerId });
    if (row) created.push(row);
  }
  if (created.length) invalidateEvents();
  return { found: found.length, created };
}
