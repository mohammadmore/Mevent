import multer from 'multer';
import { eq, and, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users, events, chains, hubs, places } from '../db/schema.ts';
import { minPayable } from '../lib/payments.ts';
import { cleanVibeTags, effectiveVibes, inferEventVibes, inferPlaceVibes } from '../lib/moods.ts';
import { parseTehran, tehranParts } from '../lib/time.ts';
import { cleanHandle, cleanImageUrl, cleanUrl } from '../lib/links.ts';
import { toLatinDigits } from '../lib/phone.ts';

// Shared helpers for the API routes: payload whitelisting, normalisation of rows
// for the client, and small geo/text utilities.

/** Something the client sent is not usable. The API answers 400 with the message. */
export class InputError extends Error {
  status = 400;
}

const MAX_INT = 2_147_483_647;

/** Text as it is stored: trimmed, null when empty. Refuses other types and texts that are too long. */
export function textField(value: unknown, label: string, max: number): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string') throw new InputError(`${label} نامعتبر است.`);
  const text = value.trim();
  if (text.length > max) throw new InputError(`${label} نباید بیشتر از ${max.toLocaleString('fa-IR')} نویسه باشد.`);
  return text || null;
}

/** A whole number (Persian digits too) within the limits. */
export function intField(value: unknown, label: string, min: number, max: number, empty: number): number {
  if (value === null || value === undefined || value === '') return empty;
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(toLatinDigits(value).replace(/[,٬\s]/g, '')) : NaN;
  if (!Number.isFinite(n)) throw new InputError(`${label} نامعتبر است.`);
  const whole = Math.round(n);
  if (whole < min || whole > max) throw new InputError(`${label} باید بین ${min.toLocaleString('fa-IR')} و ${max.toLocaleString('fa-IR')} باشد.`);
  return whole;
}

/** The id of another row, or null. */
export function idField(value: unknown, label: string): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > MAX_INT) throw new InputError(`${label} نامعتبر است.`);
  return n;
}

/** A point on the map or null; both numbers or neither. */
function pointFields(lat: unknown, lng: unknown): { lat: number | null; lng: number | null } {
  const a = toNumberOrNull(lat), b = toNumberOrNull(lng);
  if (a === null || b === null) return { lat: null, lng: null };
  if (Math.abs(a) > 90 || Math.abs(b) > 180) throw new InputError('مختصات نقشه نامعتبر است.');
  return { lat: a, lng: b };
}

function dateField(value: unknown, label: string): Date | null {
  if (value === null || value === undefined || value === '') return null;
  const date = parseTehran(value);
  if (!date || date.getUTCFullYear() < 1950 || date.getUTCFullYear() > 2200) throw new InputError(`${label} معتبر نیست.`);
  return date;
}

function urlField(value: unknown, label: string): string | null {
  const text = textField(value, label, 2000);
  if (text === null) return null;
  const url = cleanUrl(text);
  if (!url) throw new InputError(`${label} باید یک آدرس اینترنتی درست باشد (نمونه: https://example.ir).`);
  return url;
}

function imageField(value: unknown, label: string): string | null {
  const text = textField(value, label, 2000);
  if (text === null) return null;
  const url = cleanImageUrl(text);
  if (!url) throw new InputError(`نشانی ${label} درست نیست.`);
  return url;
}

const galleryField = (value: unknown) =>
  [...new Set(parseJsonArray(value).map(cleanImageUrl).filter((u): u is string => Boolean(u)))].slice(0, 30);

const tagsField = (value: unknown) =>
  [...new Set(parseJsonArray(value).filter(t => typeof t === 'string').map(t => t.trim().slice(0, 50)).filter(Boolean))].slice(0, 20);

/** Free-form details of the forms: an object of a sensible size. */
function detailsField(value: unknown): Record<string, any> {
  if (value === null) return {};
  if (typeof value !== 'object' || Array.isArray(value)) throw new InputError('جزئیات تکمیلی نامعتبر است.');
  if (JSON.stringify(value).length > 60_000) throw new InputError('جزئیات تکمیلی بیش از حد طولانی است.');
  return value as Record<string, any>;
}

/** Website and social fields shared by events and profiles. Handles are stored as the bare name. */
export function linkFields(body: any): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  if (body.website !== undefined) out.website = urlField(body.website, 'نشانی وب‌سایت');
  for (const [key, label] of [['instagram', 'اینستاگرام'], ['telegram', 'تلگرام'], ['twitter', 'توییتر']] as const) {
    if (body[key] === undefined) continue;
    const text = textField(body[key], label, 300);
    out[key] = text === null ? null : cleanHandle(key, text);
    if (text !== null && out[key] === null) throw new InputError(`شناسه ${label} درست نیست؛ فقط نام کاربری را بنویسید.`);
  }
  return out;
}

export const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

// Only raster images are accepted; the stored extension comes from the
// validated MIME type, never from the client-supplied file name.
export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => cb(null, file.mimetype in ALLOWED_IMAGE_TYPES),
});

export const PUBLIC_USER_FIELDS = {
  id: users.id,
  name: users.name,
  city: users.city,
  role: users.role,
  points: users.points,
  website: users.website,
  instagram: users.instagram,
  telegram: users.telegram,
  twitter: users.twitter,
  coverImage: users.coverImage,
  bio: users.bio,
  organizerType: users.organizerType,
  advancedDetails: users.advancedDetails,
  createdAt: users.createdAt,
};

export type PublicUser = { [K in keyof typeof PUBLIC_USER_FIELDS]: (typeof users.$inferSelect)[K] };

export function toPublicUser(u: typeof users.$inferSelect): PublicUser {
  const out: any = {};
  for (const key of Object.keys(PUBLIC_USER_FIELDS)) out[key] = (u as any)[key];
  return out;
}

export function parseJsonArray(value: unknown): any[] {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

// Older rows stored arrays as JSON strings inside jsonb columns; always hand arrays to the client.
export function normalizePlace<T extends Record<string, any>>(p: T): T & { vibes: string[] } {
  const amenities = parseJsonArray(p.amenities);
  return { ...p, galleryUrls: parseJsonArray(p.galleryUrls), amenities, vibes: placeVibes({ ...p, amenities }) };
}

/** Mood/company tags of an event: the organizer's choice plus inferred ones. */
export function eventVibes(e: { title?: string | null; description?: string | null; tags?: unknown; moods?: unknown; startTime?: Date | null; cost?: number }) {
  const startHour = e.startTime ? tehranParts(new Date(e.startTime)).hour : null;
  return effectiveVibes(e.moods, inferEventVibes({ ...e, tags: parseJsonArray(e.tags), startHour }));
}

export function placeVibes(p: { type?: string | null; name?: string | null; description?: string | null; amenities?: unknown; moods?: unknown }) {
  return effectiveVibes(p.moods, inferPlaceVibes({ ...p, amenities: parseJsonArray(p.amenities) }));
}

export function normalizeTaggedItem<T extends Record<string, any>>(item: T): T {
  return { ...item, tags: parseJsonArray(item.tags) };
}

export function normalizeVibe<T extends Record<string, any>>(v: T): T {
  const imageUrls = parseJsonArray(v.imageUrls);
  return { ...v, imageUrls, tags: parseJsonArray(v.tags), imageUrl: imageUrls[0] || null };
}

// The flow UI works with name / tag / imageUrl; the table stores title / tags / coverImage.
export function normalizeFlow<T extends Record<string, any>>(f: T) {
  const tags = parseJsonArray(f.tags);
  return { ...f, tags, name: f.title, tag: tags[0] || '', imageUrl: f.coverImage };
}

export function formatTimeSlots(slots: any): string | null {
  if (!Array.isArray(slots) || slots.length === 0) return null;
  return slots
    .filter(s => s && s.openTime && s.closeTime)
    .map(s => `${s.openTime} تا ${s.closeTime}`)
    .join('، ') || null;
}

export function formatHolidays(holidays: any): string | null {
  if (!Array.isArray(holidays) || holidays.length === 0) return null;
  return holidays.map(h => (typeof h === 'object' && h ? (h.label || h.name || h.value || '') : String(h))).filter(Boolean).join('، ') || null;
}

export function toNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function toIdArray(value: unknown): number[] {
  return [...new Set(parseJsonArray(value).map(Number).filter(v => Number.isInteger(v) && v > 0 && v <= MAX_INT))].slice(0, 100);
}

export const EVENT_STATUSES = ['PUBLISHED', 'DRAFT'];
export const CONTENT_STATUSES = ['PUBLISHED', 'DRAFT', 'PENDING', 'REJECTED', 'HIDDEN'];

// Builds a place row from the place form payload; only known columns are copied.
export function buildPlacePayload(data: any, partial: boolean) {
  const payload: any = {};
  const has = (key: string) => !partial || data[key] !== undefined;
  if (has('name')) {
    payload.name = textField(data.name, 'نام پاتوق', 200);
    if (!payload.name) throw new InputError('نام پاتوق الزامی است.');
  }
  if (has('city')) payload.city = textField(data.city, 'شهر', 50) || 'تهران';
  if (has('description')) payload.description = textField(data.description, 'توضیحات', 10_000) || '';
  if (has('type')) payload.type = textField(data.type, 'نوع پاتوق', 50) || 'CAFE';
  if (has('address')) payload.address = textField(data.address, 'آدرس', 500) || '';
  if (has('lat') || has('lng')) Object.assign(payload, pointFields(data.lat, data.lng));
  if (has('imageUrl')) payload.imageUrl = imageField(data.imageUrl, 'تصویر') || '';
  if (has('moods')) payload.moods = cleanVibeTags(data.moods);
  if (has('galleryUrls')) payload.galleryUrls = galleryField(data.galleryUrls);
  if (has('status')) payload.status = CONTENT_STATUSES.includes(data.status) ? data.status : 'PUBLISHED';
  const adv = data.advancedDetails;
  if (adv && typeof adv === 'object') {
    payload.advancedDetails = detailsField(adv);
    if (adv.regularTimeSlots) payload.workingHours = formatTimeSlots(adv.regularTimeSlots);
    if (adv.regularHolidays) payload.holidays = formatHolidays(adv.regularHolidays);
    if (adv.features) payload.amenities = parseJsonArray(adv.features);
  }
  return payload;
}

/** Prices the site itself can collect: toman and rial. Anything else is only shown, with a sale link. */
export const SOLD_CURRENCIES = ['IRT', 'IRR'];
const CURRENCIES = [...SOLD_CURRENCIES, 'USD', 'EUR'];
/** The city of an imported event whose page does not name one; it must be set before publishing. */
export const UNKNOWN_CITY = 'نامشخص';

// Whitelists the event columns a client may set. Ownership fields are decided by the caller.
export function buildEventPayload(body: any, partial: boolean) {
  const payload: any = {};
  if (!body || typeof body !== 'object') return payload;
  if (body.title !== undefined) {
    payload.title = textField(body.title, 'عنوان رویداد', 200);
    if (!payload.title) throw new InputError('عنوان رویداد الزامی است');
  }
  if (body.city !== undefined) {
    const city = textField(body.city, 'شهر', 50);
    if (city) payload.city = city; // the column is required: an empty value keeps the old one
  }
  if (body.description !== undefined) payload.description = textField(body.description, 'توضیحات', 20_000);
  if (body.fuzzyTime !== undefined) payload.fuzzyTime = textField(body.fuzzyTime, 'زمان تقریبی', 200);
  if (body.bgIcon !== undefined) payload.bgIcon = textField(body.bgIcon, 'آیکن', 50);
  if (body.imageUrl !== undefined) payload.imageUrl = imageField(body.imageUrl, 'تصویر');
  if (body.ticketUrl !== undefined) payload.ticketUrl = urlField(body.ticketUrl, 'لینک خرید بلیت');
  Object.assign(payload, linkFields(body));
  if (body.currency !== undefined) {
    payload.currency = textField(body.currency, 'واحد پول', 10)?.toUpperCase() || 'IRT';
    if (!CURRENCIES.includes(payload.currency)) throw new InputError('واحد پول نامعتبر است.');
  }
  if (body.startTime !== undefined) payload.startTime = dateField(body.startTime, 'زمان شروع');
  if (body.endTime !== undefined) payload.endTime = dateField(body.endTime, 'زمان پایان');
  if (body.cost !== undefined) payload.cost = intField(body.cost, 'قیمت بلیت', 0, 200_000_000, 0);
  if (body.capacity !== undefined) payload.capacity = intField(body.capacity, 'ظرفیت', 1, 1_000_000, 100);
  if (body.tags !== undefined) payload.tags = tagsField(body.tags);
  if (body.moods !== undefined) payload.moods = cleanVibeTags(body.moods);
  if (body.galleryUrls !== undefined) payload.galleryUrls = galleryField(body.galleryUrls);
  if (body.hubIds !== undefined) payload.hubIds = toIdArray(body.hubIds);
  if (body.coOrganizerIds !== undefined) payload.coOrganizerIds = toIdArray(body.coOrganizerIds);
  if (body.hubId !== undefined) payload.hubId = idField(body.hubId, 'اکیپ');
  if (body.placeId !== undefined) payload.placeId = idField(body.placeId, 'پاتوق');
  if (body.chainId !== undefined) payload.chainId = idField(body.chainId, 'زنجیره');
  if (body.advancedDetails !== undefined) payload.advancedDetails = detailsField(body.advancedDetails);
  if (body.status !== undefined && EVENT_STATUSES.includes(body.status)) payload.status = body.status;
  if (body.location && typeof body.location === 'object') {
    payload.address = textField(body.location.address, 'آدرس', 500);
    Object.assign(payload, pointFields(body.location.lat, body.location.lng));
  }
  if (!partial && !payload.status) payload.status = 'PUBLISHED';
  return payload;
}

/** Rules that need the whole event: what is being saved together with what it already had. */
export async function checkEvent(event: any, changed: any) {
  if (event.startTime && event.endTime && event.endTime <= event.startTime) throw new InputError('زمان پایان باید بعد از زمان شروع باشد.');
  if (event.status === 'PUBLISHED' && event.city === UNKNOWN_CITY) throw new InputError('پیش از انتشار، شهر رویداد را مشخص کنید.');
  if (event.cost > 0 && !event.ticketUrl && (changed.cost !== undefined || changed.currency !== undefined || changed.ticketUrl !== undefined)) {
    if (!SOLD_CURRENCIES.includes(event.currency || 'IRT')) {
      throw new InputError('خرید داخل سایت فقط با تومان ممکن است؛ برای قیمت ارزی، لینک خرید بلیت را وارد کنید.');
    }
    if (event.cost < minPayable(event.currency)) throw new InputError(`قیمت بلیت باید صفر یا دست‌کم ${minPayable(event.currency).toLocaleString('fa-IR')} ${event.currency === 'IRR' ? 'ریال' : 'تومان'} باشد.`);
  }
  const refs: [id: unknown, table: any, label: string][] = [[changed.placeId, places, 'پاتوق'], [changed.chainId, chains, 'زنجیره'], [changed.hubId, hubs, 'اکیپ']];
  for (const [id, table, label] of refs) {
    if (typeof id !== 'number') continue;
    const [row] = await db.select({ id: table.id }).from(table).where(eq(table.id, id));
    if (!row) throw new InputError(`${label} انتخاب‌شده وجود ندارد.`);
  }
}

export function buildVibePayload(body: any, partial: boolean) {
  const payload: any = {};
  const title = body.title || body.name;
  if (title !== undefined || !partial) payload.title = textField(title, 'عنوان', 200) || 'حال و هوای جدید';
  for (const [key, label, max] of [['description', 'توضیحات', 10_000], ['areaName', 'نام محدوده', 200], ['bestTimeToExperience', 'بهترین زمان', 200]] as const) {
    if (body[key] !== undefined) payload[key] = textField(body[key], label, max);
  }
  if (body.city !== undefined || !partial) payload.city = textField(body.city, 'شهر', 50) || 'تهران';
  // The form edits a single cover (imageUrl), which is always the first entry of imageUrls.
  if (typeof body.imageUrl === 'string') {
    const rest = galleryField(body.imageUrls).slice(1);
    const cover = imageField(body.imageUrl, 'تصویر');
    payload.imageUrls = cover ? [cover, ...rest] : rest;
  } else if (body.imageUrls !== undefined) {
    payload.imageUrls = galleryField(body.imageUrls);
  }
  if (body.tags !== undefined) payload.tags = tagsField(body.tags);
  if (body.status !== undefined && CONTENT_STATUSES.includes(body.status)) payload.status = body.status;
  const adv = body.advancedDetails;
  if (adv && typeof adv === 'object') {
    payload.advancedDetails = detailsField(adv);
    const waypoints = parseJsonArray(adv.waypoints).filter(w => Number.isFinite(w?.lat) && Number.isFinite(w?.lng));
    if (waypoints.length > 0) {
      payload.polygon = waypoints;
      payload.centerLat = waypoints.reduce((sum, w) => sum + w.lat, 0) / waypoints.length;
      payload.centerLng = waypoints.reduce((sum, w) => sum + w.lng, 0) / waypoints.length;
    }
    if (!payload.bestTimeToExperience && adv.scheduleType !== 'variable') {
      const slots = formatTimeSlots(adv.regularTimeSlots);
      if (slots) payload.bestTimeToExperience = slots;
    }
  }
  return payload;
}

export function buildFlowPayload(body: any, partial: boolean) {
  const payload: any = {};
  const title = body.title || body.name;
  if (title !== undefined || !partial) payload.title = textField(title, 'عنوان', 200) || '';
  if (body.description !== undefined) payload.description = textField(body.description, 'توضیحات', 10_000);
  if (body.city !== undefined || !partial) payload.city = textField(body.city, 'شهر', 50) || 'تهران';
  const cover = body.coverImage ?? body.imageUrl;
  if (cover !== undefined) payload.coverImage = imageField(cover, 'تصویر');
  if (body.tags !== undefined) payload.tags = tagsField(body.tags);
  else if (body.tag !== undefined) payload.tags = tagsField([body.tag]);
  else if (!partial) payload.tags = [];
  if (body.activeFrom !== undefined) payload.activeFrom = dateField(body.activeFrom, 'تاریخ شروع');
  if (body.activeTo !== undefined) payload.activeTo = dateField(body.activeTo, 'تاریخ پایان');
  if (body.status !== undefined && CONTENT_STATUSES.includes(body.status)) payload.status = body.status;
  return payload;
}

// Inserts or updates a chain and (re)links the chosen events to it. An organizer links their own
// events; an admin any event.
export async function saveChain(chainId: number | null, body: any, editor: typeof users.$inferSelect) {
  const payload: any = {};
  if (body.name !== undefined) {
    payload.name = textField(body.name, 'نام زنجیره', 200);
    if (!payload.name) throw new InputError('نام زنجیره الزامی است');
  }
  if (body.city !== undefined) payload.city = textField(body.city, 'شهر', 50) || 'تهران';
  if (body.description !== undefined) payload.description = textField(body.description, 'توضیحات', 10_000);
  if (body.coverImage !== undefined) payload.coverImage = imageField(body.coverImage, 'تصویر');
  if (body.tags !== undefined) payload.tags = tagsField(body.tags);
  if (body.status !== undefined && CONTENT_STATUSES.includes(body.status)) payload.status = body.status;

  let row: typeof chains.$inferSelect | undefined;
  if (chainId === null) {
    row = (await db.insert(chains).values({ ...payload, name: payload.name, organizerId: editor.id }).returning())[0];
  } else {
    row = Object.keys(payload).length > 0
      ? (await db.update(chains).set(payload).where(eq(chains.id, chainId)).returning())[0]
      : (await db.select().from(chains).where(eq(chains.id, chainId)))[0];
  }
  if (!row) return null;

  if (body.eventIds !== undefined) {
    const ids = toIdArray(body.eventIds);
    const allowed = editor.role === 'ADMIN' ? undefined : eq(events.organizerId, editor.id);
    await db.update(events).set({ chainId: null }).where(and(eq(events.chainId, row.id), allowed));
    if (ids.length > 0) await db.update(events).set({ chainId: row.id }).where(and(inArray(events.id, ids), allowed));
  }
  return row;
}

const CRAWLED_TAGS: [RegExp, string][] = [
  [/نمایشگاه/, '#نمایشگاه'], [/کنسرت|موسیقی/, '#موسیقی'], [/تئاتر|نمایش(?!گاه)/, '#تئاتر'], [/کارگاه|دوره|آموزش|وبینار/, '#آموزشی'],
  [/همایش|کنفرانس|سمینار|کنگره/, '#همایش'], [/جشنواره/, '#جشنواره'], [/ورزش|مسابقه|دو[ی]? همگانی|کوه‌?نوردی/, '#ورزشی'], [/سینما|فیلم/, '#سینما'],
];

/**
 * Maps an extracted (crawled) event onto known columns only; page content is untrusted. It is saved
 * as a draft: an admin looks at it, completes what the page did not say, and publishes it.
 */
export function crawledEventToRow(eventData: any, sourceUrl: string, organizerId: number, cities: string[]) {
  const title = String(eventData.title).trim().slice(0, 200);
  const text = normalizePersianText(`${title} ${eventData.address || ''} ${eventData.description || ''}`);
  const start = parseTehran(eventData.startTime), end = parseTehran(eventData.endTime);
  const found = cities.map(c => ({ c, at: ` ${text} `.search(new RegExp(`(?<![\\p{L}])${escapeRegExp(normalizePersianText(c))}(?![\\p{L}])`, 'u')) }))
    .filter(x => x.at >= 0).sort((a, b) => a.at - b.at)[0];
  const cost = Number(eventData.cost);
  return {
    title,
    description: eventData.description ? String(eventData.description).slice(0, 5000) : null,
    city: found?.c || UNKNOWN_CITY,
    address: eventData.address ? String(eventData.address).slice(0, 500) : null,
    lat: toNumberOrNull(eventData.lat),
    lng: toNumberOrNull(eventData.lng),
    cost: Number.isFinite(cost) ? Math.min(200_000_000, Math.max(0, Math.round(cost))) : 0,
    ticketUrl: cleanUrl(sourceUrl),
    startTime: start,
    endTime: start && end && end > start ? end : null,
    status: 'DRAFT',
    source: 'CRAWLER',
    tags: CRAWLED_TAGS.filter(([re]) => re.test(title)).map(([, tag]) => tag).slice(0, 3),
    organizerId,
  };
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const p = 0.017453292519943295;
  const c = Math.cos;
  const a = 0.5 - c((lat2 - lat1) * p) / 2 + c(lat1 * p) * c(lat2 * p) * (1 - c((lon2 - lon1) * p)) / 2;
  return 12742 * Math.asin(Math.sqrt(a));
}

export function normalizePersianText(str: string | null | undefined): string {
  if (!str) return '';
  return str
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/أ|إ|آ/g, 'ا')
    .replace(/ئ/g, 'ی')
    .replace(/[\u064B-\u065F]/g, '')
    .toLowerCase()
    .trim();
}

/** Adds the public organizer profile and a `location` object, as the client expects. */
export async function formatEvents<T extends { organizerId: number; address: string | null; lat: number | null; lng: number | null }>(rows: T[]) {
  const team = (e: T) => parseJsonArray((e as any).coOrganizerIds).filter(Number.isInteger) as number[];
  const orgIds = [...new Set(rows.flatMap(e => [e.organizerId, ...team(e)]))];
  const organizers = orgIds.length ? await db.select(PUBLIC_USER_FIELDS).from(users).where(inArray(users.id, orgIds)) : [];
  const orgMap = new Map(organizers.map(o => [o.id, o]));
  return rows.map(e => ({
    ...e,
    tags: parseJsonArray((e as any).tags),
    moods: cleanVibeTags((e as any).moods),
    vibes: eventVibes(e as any),
    location: { address: e.address, lat: e.lat, lng: e.lng },
    organizer: orgMap.get(e.organizerId) || null,
    coOrganizers: team(e).map(id => orgMap.get(id)).filter(Boolean),
  }));
}

export function eventUrl(id: number) {
  return `/events/${id}`;
}
