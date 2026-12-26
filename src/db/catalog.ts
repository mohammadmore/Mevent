import { and, eq, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { containsNormalized, normalizePersianText } from './persian.ts';
import { events, places } from './schema.ts';

export type EventRow = typeof events.$inferSelect;
export type PlaceRow = typeof places.$inferSelect;

const mentions = (city: string | undefined, ...columns: Parameters<typeof containsNormalized>[0][]) =>
  city ? or(...columns.map((c) => containsNormalized(c, normalizePersianText(city)))) : undefined;

/** Published events that are not over yet, optionally in one city only. */
export const currentEvents = (city?: string) =>
  db.select().from(events).where(and(
    eq(events.status, 'PUBLISHED'),
    or(sql`${events.startTime} IS NULL`, sql`coalesce(${events.endTime}, ${events.startTime} + interval '3 hours') >= now()`),
    mentions(city, events.city, events.address),
  )).orderBy(sql`${events.startTime} ASC NULLS LAST`, events.id).limit(500);

export const publishedPlaces = (city?: string) =>
  db.select().from(places).where(and(
    eq(places.status, 'PUBLISHED'),
    mentions(city, places.city, places.address),
  )).orderBy(places.id).limit(500);

const MAJOR_CITIES = [
  'تهران', 'شیراز', 'اصفهان', 'مشهد', 'تبریز', 'کیش', 'رشت', 'یزد', 'کاشان', 'کرج', 'قم', 'اهواز', 'کرمان', 'همدان',
  'ارومیه', 'کرمانشاه', 'بندرعباس', 'قشم', 'گرگان', 'ساری', 'قزوین', 'زنجان', 'اردبیل', 'بوشهر', 'سنندج',
];

/** Cities that can be recognised in a sentence: the large ones and every one that has an event or place. */
export async function knownCities(): Promise<string[]> {
  const [fromEvents, fromPlaces] = await Promise.all([
    db.selectDistinct({ city: events.city }).from(events).limit(500),
    db.selectDistinct({ city: places.city }).from(places).limit(500),
  ]);
  return [...new Set([...MAJOR_CITIES, ...[...fromEvents, ...fromPlaces].map((r) => r.city)])];
}
