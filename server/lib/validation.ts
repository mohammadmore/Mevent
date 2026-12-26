import type { Request } from 'express';
import { z } from 'zod';
import { normalizeEmail, normalizePhone, normalizeUsername, SIGNUP_METHODS } from '../../src/lib/identifiers.ts';
import { HttpError } from './errors.ts';

const MAX_INT = 2_147_483_647;

export function idParam(req: Request, name = 'id'): number {
  const id = Number(req.params[name]);
  if (!Number.isInteger(id) || id <= 0 || id > MAX_INT) throw new HttpError(400, 'شناسه نامعتبر است.');
  return id;
}

const emptyToNull = (v: unknown) => (v === '' || v === undefined ? null : v);

const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) => z.preprocess(emptyToNull, text(max).nullable());

/** A URL, handle or upload path. Blocks schemes that run script when rendered as a link. */
const optionalLink = z.preprocess(
  emptyToNull,
  // eslint-disable-next-line no-control-regex -- browsers ignore control characters before a scheme
  text(2000).refine((v) => !/^[\s\u0000-\u001f]*(javascript|data|vbscript):/i.test(v), 'نشانی نامعتبر است').nullable(),
);

const lat = z.preprocess(emptyToNull, z.coerce.number().min(-90).max(90).nullable());
const lng = z.preprocess(emptyToNull, z.coerce.number().min(-180).max(180).nullable());
const date = z.preprocess(emptyToNull, z.coerce.date().nullable());
const id = z.coerce.number().int().positive().max(MAX_INT);
const optionalId = z.preprocess(emptyToNull, id.nullable());
const tags = z.array(text(100)).max(50);
const links = z.array(text(2000).refine((v) => /^(https?:\/\/|\/uploads\/)/i.test(v), 'نشانی نامعتبر است')).max(50);
const status = z.enum(['PUBLISHED', 'DRAFT', 'CANCELLED']);
const json = z.record(z.string(), z.unknown()).refine((v) => JSON.stringify(v).length <= 100_000, 'حجم اطلاعات زیاد است');

// Every key is optional: `eventInput` requires a title, updates send only what changed.
export const eventPatch = z.object({
  title: text(300).min(1),
  city: text(100).min(1),
  description: optionalText(20_000),
  startTime: date,
  endTime: date,
  fuzzyTime: optionalText(500),
  location: z.object({ address: optionalText(1000), lat, lng }).partial(),
  cost: z.coerce.number().int().min(0).max(MAX_INT / 2),
  currency: z.preprocess((v) => v || 'IRT', text(10)),
  capacity: z.coerce.number().int().min(1).max(1_000_000),
  organizerId: optionalId,
  coOrganizerIds: z.array(id).max(50),
  imageUrl: optionalLink,
  ticketUrl: optionalLink,
  hubId: optionalId,
  hubIds: z.array(id).max(50),
  placeId: optionalId,
  tags,
  galleryUrls: links,
  bgIcon: optionalText(50),
  website: optionalLink,
  instagram: optionalLink,
  telegram: optionalLink,
  twitter: optionalLink,
  advancedDetails: json,
  status,
}).partial();
export const eventInput = eventPatch.required({ title: true });
export type EventPatch = z.infer<typeof eventPatch>;

export const placePatch = z.object({
  name: text(300).min(1),
  city: text(100).min(1),
  description: optionalText(20_000),
  type: text(50).min(1),
  address: optionalText(1000),
  lat,
  lng,
  imageUrl: optionalLink,
  galleryUrls: links,
  status,
  workingHours: optionalText(10_000),
  holidays: optionalText(1000),
  amenities: tags,
}).partial();
export const placeInput = placePatch.required({ name: true });

export const chainPatch = z.object({
  name: text(300).min(1),
  city: text(100).min(1),
  description: optionalText(20_000),
  coverImage: optionalLink,
  tags,
  status,
  eventIds: z.array(id).max(500),
}).partial();
export const chainInput = chainPatch.required({ name: true });

export const vibePatch = z.object({
  title: text(300).min(1),
  city: text(100).min(1),
  description: optionalText(20_000),
  areaName: optionalText(300),
  polygon: z.array(z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })).max(500),
  bestTimeToExperience: optionalText(1000),
  imageUrls: links,
  tags,
  status,
}).partial();
export const vibeInput = vibePatch.required({ title: true });

export const flowPatch = z.object({
  title: text(300).min(1),
  city: text(100).min(1),
  description: optionalText(20_000),
  coverImage: optionalLink,
  activeFrom: date,
  activeTo: date,
  tags: tags.min(1),
  status,
}).partial();
export const flowInput = flowPatch.required({ title: true, tags: true });

export const hubInput = z.object({
  name: text(200).min(1),
  city: text(100).min(1).optional(),
  description: optionalText(5000).optional(),
  type: text(50).min(1).default('عمومی'),
  imageUrl: optionalLink.optional(),
});

export const hubPatch = hubInput.omit({ type: true }).partial();

export const profilePatch = z.object({
  name: text(200).min(1),
  city: text(100).min(1),
  bio: optionalText(2000),
  coverImage: optionalLink,
  organizerType: z.enum(['INDIVIDUAL', 'CORPORATE']),
  website: optionalLink,
  instagram: optionalLink,
  telegram: optionalLink,
  twitter: optionalLink,
}).partial();

export const syncInput = z.object({ ref: id.optional().catch(undefined) }).catch({});
export const preferencesInput = z.object({ preferences: tags });
export const roleInput = z.object({ role: z.enum(['USER', 'ORGANIZER', 'ADMIN']) });
export const interactionInput = z.object({ eventId: id, type: z.enum(['SAVE', 'RSVP', 'VIEW', 'SHARE']) });
export const ticketInput = z.object({ eventId: id, plusOne: z.boolean().default(false) });
export const finderInput = z.object({ message: text(1000).min(1) });
export const crawlInput = z.object({ url: z.string().max(2000).optional() });

const settingSchemas = {
  event_categories: z.array(text(100).min(1)).min(1).max(100),
  event_bg_icons: z.array(z.unknown()).max(500),
  event_basic_fields: z.array(z.unknown()).max(500),
  event_advanced_fields: z.array(z.unknown()).max(500),
  /** Which kinds of new accounts are accepted. Never empty: that would close sign-up by accident. */
  signup_methods: z.array(z.enum(SIGNUP_METHODS)).min(1).transform((v) => [...new Set(v)]),
  /** Places, vibes and flows from organizers wait for an admin. */
  require_approval: z.boolean(),
};
export const SETTING_KEYS = Object.keys(settingSchemas) as (keyof typeof settingSchemas)[];
export const settingInput = z.object({
  key: z.enum(SETTING_KEYS as [keyof typeof settingSchemas, ...(keyof typeof settingSchemas)[]]),
  value: z.unknown(),
}).transform(({ key, value }) => ({ key, value: settingSchemas[key].parse(value) as unknown }));

// --- Accounts ---
const password = z.string().min(8, 'رمز عبور باید دست‌کم ۸ نویسه باشد.').max(200, 'رمز عبور خیلی بلند است.');
const identifierOf = (normalize: (v: string) => string | null, message: string) =>
  z.string().max(200).transform((v, ctx) => {
    const id = normalize(v);
    if (!id) ctx.addIssue({ code: 'custom', message });
    return id ?? '';
  });
const displayName = text(200).min(1, 'نام را وارد کنید.');
export const registerInput = z.discriminatedUnion('method', [
  z.object({ method: z.literal('email'), identifier: identifierOf(normalizeEmail, 'نشانی ایمیل درست نیست.'), name: displayName, password }),
  z.object({ method: z.literal('phone'), identifier: identifierOf(normalizePhone, 'شماره موبایل درست نیست. نمونه: ۰۹۱۲۳۴۵۶۷۸۹'), name: displayName, password }),
  z.object({ method: z.literal('username'), identifier: identifierOf(normalizeUsername, 'نام کاربری باید ۳ تا ۳۰ حرف انگلیسی، عدد یا _ باشد و با حرف شروع شود.'), name: displayName, password }),
]);
export const loginInput = z.object({ identifier: z.string().min(1).max(200), password: z.string().min(1).max(200) });
export const resetInput = z.object({ identifier: z.string().min(1).max(200), recoveryCode: z.string().min(1).max(60), password });
export const changePasswordInput = z.object({ currentPassword: z.string().min(1).max(200), password });

export const checkInInput = z.object({ code: text(100).min(1) });
export const blockInput = z.object({ blocked: z.boolean() });
export const pageQuery = z.object({
  q: text(200).optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
});
export const searchQuery = z.object({ q: text(200).min(1) });
export const savedTripInput = z.object({ data: json });

export const tripInput = z.object({
  city: z.preprocess((v) => v || 'تهران', text(100)),
  startDate: text(40).optional(),
  endDate: text(40).optional(),
  preferences: z.array(text(100)).max(30).default([]),
  tripStyle: z.preprocess((v) => v || 'دوستانه', text(100)),
});

export const locationQuery = z.object({
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  radius: z.coerce.number().min(0.1).max(500).default(10),
  tag: text(100).optional(),
});

/** Throws when a patch has nothing to update (an empty SQL SET is an error). */
export function requireChanges<T extends object>(patch: T): T {
  if (Object.values(patch).every((v) => v === undefined)) throw new HttpError(400, 'هیچ تغییری ارسال نشده است.');
  return patch;
}
