import type { z } from 'zod';
import { currentEvents, publishedPlaces, type EventRow, type PlaceRow } from '../../src/db/catalog.ts';
import { isOpenAt } from '../../src/lib/schedule.ts';
import { eventTopics, placeTopics } from './finder.ts';
import { addDays, dayLabel, tehranTime } from './tehran.ts';
import { overlap, topicsOf } from './topics.ts';
import type { tripInput } from './validation.ts';

type TripInput = z.infer<typeof tripInput>;

const MAX_DAYS = 10;
const DEFAULT_DAYS = 3;

/** `visitHour` is when a place has to be open. `suits` are the kinds of places that fit the time of day. */
const SLOTS = [
  { key: 'morning', until: 12, visitHour: 10, suits: ['history', 'nature', 'art'], verb: 'بازدید از' },
  { key: 'afternoon', until: 17, visitHour: 15, suits: ['art', 'shopping', 'books', 'history'], verb: 'سر زدن به' },
  { key: 'evening', until: 24, visitHour: 20, suits: ['cafe', 'food', 'stage'], verb: 'گذراندن شب در' },
] as const;
type SlotKey = (typeof SLOTS)[number]['key'];

interface Activity {
  title: string;
  description: string;
  relatedEventId: number | null;
  relatedPlaceId: number | null;
}

/** What each trip style adds to the interests that were picked. */
const styleTopics = (style: string) => topicsOf(
  /خانواد/.test(style) ? 'خانواده بازی طبیعت' : '',
  /فرهنگ|آرام/.test(style) ? 'تاریخ هنر طبیعت کتاب' : '',
  /دوست|مجرد/.test(style) ? 'کافه بازی' : '',
);

const isDay = (value: string | undefined): value is string => !!value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !isNaN(Date.parse(value));

export function tripDays(startDate: string | undefined, endDate: string | undefined, now = new Date()): string[] {
  const today = tehranTime(now).day;
  const first = isDay(startDate) && startDate > today ? startDate : today;
  const last = isDay(endDate) && endDate >= first ? endDate : addDays(first, isDay(endDate) ? 0 : DEFAULT_DAYS - 1);
  const days = [first];
  while (days.length < MAX_DAYS && days[days.length - 1] < last) days.push(addDays(days[days.length - 1], 1));
  return days;
}

const slotAt = (hour: number): SlotKey => SLOTS.find((s) => hour < s.until)!.key;

export function buildPlan(input: TripInput, eventsPool: EventRow[], placesPool: PlaceRow[], now = new Date()) {
  const { city, tripStyle } = input;
  const days = tripDays(input.startDate, input.endDate, now);
  const interests = topicsOf(...input.preferences);
  const extra = styleTopics(tripStyle);
  const lowBudget = /اقتصاد|کم هزینه|کم‌هزینه/.test(tripStyle);
  const fit = (topics: Set<string>) => 3 * overlap(interests, topics) + overlap(extra, topics);

  const rankedEvents = eventsPool
    .filter((e) => e.startTime && tehranTime(e.startTime).day <= days[days.length - 1] && tehranTime(e.endTime ?? e.startTime).day >= days[0])
    .map((e) => ({ e, score: fit(eventTopics(e)) + (lowBudget && e.cost === 0 ? 2 : 0) }))
    .sort((a, b) => b.score - a.score)
    .map((r) => r.e);
  const rankedPlaces = placesPool.map((p) => ({ p, topics: placeTopics(p) }));

  // Events come first because they have a fixed time. The best match gets the slot.
  const booked = new Map<string, EventRow>();
  for (const event of rankedEvents) {
    const start = tehranTime(event.startTime!);
    const lastDay = tehranTime(event.endTime ?? event.startTime!).day;
    const free = days
      .filter((day) => day >= start.day && day <= lastDay)
      // An exhibition that runs for days can be visited in any afternoon.
      .map((day) => `${day} ${day === start.day ? slotAt(start.hour) : 'afternoon'}`)
      .find((slot) => !booked.has(slot));
    if (free) booked.set(free, event);
  }

  const usedPlaces = new Set<number>();
  const pickPlace = (day: string, slot: (typeof SLOTS)[number]): PlaceRow | undefined => {
    // Wall-clock time: opening hours have no time zone.
    const [y, m, d] = day.split('-').map(Number);
    const visit = new Date(y, m - 1, d, slot.visitHour);
    const suits = new Set<string>(slot.suits);
    let best: { place: PlaceRow; score: number } | undefined;
    for (const { p, topics } of rankedPlaces) {
      if (usedPlaces.has(p.id) || isOpenAt(p.workingHours, p.holidays, visit) === false) continue;
      const score = fit(topics) + 2 * overlap(suits, topics);
      if (!best || score > best.score) best = { place: p, score };
    }
    if (best) usedPlaces.add(best.place.id);
    return best?.place;
  };

  const activity = (day: string, slot: (typeof SLOTS)[number]): Activity => {
    const event = booked.get(`${day} ${slot.key}`);
    if (event) {
      return { title: `رویداد «${event.title}»`, description: event.description || event.address || '', relatedEventId: event.id, relatedPlaceId: null };
    }
    const place = pickPlace(day, slot);
    if (place) {
      return { title: `${slot.verb} ${place.name}`, description: place.description || place.address || '', relatedEventId: null, relatedPlaceId: place.id };
    }
    return { title: 'وقت آزاد', description: `برای این زمان رویداد یا مکان دیگری در ${city} ثبت نشده است.`, relatedEventId: null, relatedPlaceId: null };
  };

  const plan = days.map((day, i) => {
    const [morning, afternoon, evening] = SLOTS.map((slot) => activity(day, slot));
    return { dayNumber: i + 1, dateLabel: dayLabel(day), morning, afternoon, evening };
  });

  // Everything the plan links to is returned, so that each link can be opened.
  const events = [...booked.values()];
  const places = placesPool.filter((p) => usedPlaces.has(p.id));
  const count = (n: number) => n.toLocaleString('fa-IR');
  return {
    title: `برنامه ${count(days.length)} روزه ${city}`,
    city,
    summary: events.length || places.length
      ? `${count(events.length)} رویداد و ${count(places.length)} مکان ثبت‌شده در ${city}، بر اساس تاریخ سفر، ساعت کاری و علایق شما.`
      : `هنوز رویداد یا مکانی برای این تاریخ‌ها در ${city} ثبت نشده است.`,
    tips: [
      ...(events.some((e) => e.cost > 0) ? ['بعضی رویدادهای این برنامه بلیت دارند؛ پیش از سفر تهیه کنید.'] : []),
      ...(places.some((p) => !p.workingHours) ? ['ساعت کاری بعضی مکان‌ها ثبت نشده است؛ پیش از رفتن تماس بگیرید.'] : []),
    ],
    days: plan,
    events,
    places,
  };
}

/** Only rows that belong to the target city are used; there is no fallback to other cities. */
export async function planTrip(input: TripInput) {
  const [eventsPool, placesPool] = await Promise.all([currentEvents(input.city), publishedPlaces(input.city)]);
  return buildPlan(input, eventsPool, placesPool);
}
