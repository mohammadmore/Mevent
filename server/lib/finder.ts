import { normalizePersianText } from '../../src/db/persian.ts';
import type { EventRow, PlaceRow } from '../../src/db/catalog.ts';
import { addDays, dayLabel, tehranTime, weekday } from './tehran.ts';
import { overlap, topicOfWord, topicsOf, toWords } from './topics.ts';

const toLatinDigits = (text: string) => text.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));

// Matched before anything else, longest names first: «پنجشنبه» contains «شنبه».
const WEEKDAYS: [string, number][] = [
  ['یک ?شنبه', 0], ['دو ?شنبه', 1], ['سه ?شنبه', 2], ['چهار ?شنبه', 3], ['پنج ?شنبه', 4], ['جمعه', 5], ['شنبه', 6],
];
const FREE = /(?<!\p{L})(رایگان|مجانی|مفت)/u;
const PLACE = /(?<!\p{L})(کافه|کافی شاپ|پاتوق|رستوران|موزه|پارک|بوستان|مکان|جاهای|جاذبه|کتابفروشی)/u;
const EVENT = /(?<!\p{L})(رویداد|برنامه|ایونت)/u;

/** Words that carry no search meaning. */
const STOPWORDS = new Set(toWords(`
  سلام درود مرسی ممنون لطفا خسته نباشید خوبی من تو ما شما او که و یا با از در به برای تا رو را هم چه چی چیه کدام کدوم کجا کجاست کی چطور چند
  یک یه این اون آن است هست هستن هستند نیست داره دارید دارین دارم داری میخوام می خوام میخواهم خواهم میخوایم میشه شه شود برم بریم میرم بروم برویم رفتن دنبال میگردم گردم میگردی
  نشون نشان بده بدید بهم معرفی کن کنید کنی پیشنهاد پیدا بگو دوست خوب خوبی خوبه عالی بهترین جالب باحال جدید همه هر چیز چیزی جا جای جایی نزدیک نزدیکترین اطراف
  رویداد رویدادها رویدادهای برنامه برنامه‌ها ها های ای ایونت شهر مکان مکانی پاتوق زیر کمتر حداکثر هزینه قیمت بلیت بلیط ارزان ارزون پولی تومان تومن هزار میلیون روز ساعت حالا الان هفته ماه وقت
`));

export interface Query {
  city?: string;
  freeOnly: boolean;
  paidOnly: boolean;
  maxCost?: number;
  /** First and last day, in Tehran. */
  days?: { from: string; to: string };
  eveningOnly: boolean;
  topics: Set<string>;
  /** Meaningful words that belong to no topic, such as a title. */
  words: string[];
  wantsPlaces: boolean;
  wantsEvents: boolean;
}

/** Reads what a person typed, for example «کنسرت رایگان آخر هفته در شیراز». */
export function parseQuery(message: string, cities: string[], now = new Date()): Query {
  let text = ` ${toLatinDigits(normalizePersianText(message)).replace(/[^\p{L}\p{N}]+/gu, ' ')} `;
  const take = (pattern: RegExp) => {
    const match = text.match(pattern);
    if (match) text = text.replace(pattern, ' ');
    return match;
  };
  const today = tehranTime(now).day;

  // The longest name wins: «بندر عباس» before «عباس».
  const city = [...cities].sort((a, b) => b.length - a.length).find((c) => {
    const name = toWords(c).join(' ');
    if (!name || !text.includes(` ${name} `)) return false;
    text = text.replace(` ${name} `, ' ');
    return true;
  });

  const budget = take(/ (?:زیر|کمتر از|حداکثر|تا) (\d+) ?(هزار|میلیون)? ?(?:تومان|تومن)? /);
  // A bare «تا 5» is more likely an hour than a price.
  const maxCost = budget && (budget[2] || Number(budget[1]) >= 1000)
    ? Number(budget[1]) * (budget[2] === 'میلیون' ? 1_000_000 : budget[2] ? 1000 : 1)
    : undefined;

  let days: Query['days'];
  const eveningOnly = !!take(/ امشب /);
  if (eveningOnly || take(/ امروز /)) days = { from: today, to: today };
  else if (take(/ پس ?فردا /)) days = { from: addDays(today, 2), to: addDays(today, 2) };
  else if (take(/ فردا /)) days = { from: addDays(today, 1), to: addDays(today, 1) };
  else if (take(/ (?:اخر|تعطیلات) هفته /)) {
    // Thursday and Friday; on Friday only today is left.
    const thursday = weekday(today) === 5 ? today : addDays(today, (4 - weekday(today) + 7) % 7);
    days = { from: thursday, to: weekday(today) === 5 ? today : addDays(thursday, 1) };
  } else if (take(/ این هفته /)) days = { from: today, to: addDays(today, (5 - weekday(today) + 7) % 7) };
  else if (take(/ این ماه /)) days = { from: today, to: addDays(today, 30) };
  else {
    for (const [name, number] of WEEKDAYS) {
      if (!take(new RegExp(` ${name} `))) continue;
      const day = addDays(today, (number - weekday(today) + 7) % 7);
      days = { from: day, to: day };
      break;
    }
  }

  const topics = new Set<string>();
  const words: string[] = [];
  const wantsPlaces = PLACE.test(text);
  const wantsEvents = EVENT.test(text);
  const freeOnly = !!take(new RegExp(FREE, 'u'));
  const paidOnly = / پولی /.test(text);
  for (const word of toWords(text)) {
    if (STOPWORDS.has(word) || /^\d+$/.test(word)) continue;
    const topic = topicOfWord(word);
    if (topic) topics.add(topic);
    else if (word.length > 1) words.push(word);
  }
  return { city, freeOnly, paidOnly, maxCost, days, eveningOnly, topics, words, wantsPlaces, wantsEvents };
}

const tagsOf = (value: unknown) => (Array.isArray(value) ? value.join(' ') : '');

export const eventTopics = (e: EventRow) => topicsOf(e.title, tagsOf(e.tags), e.description);
export const placeTopics = (p: PlaceRow) => topicsOf(p.name, p.type, p.description);

/** Zero when the item has nothing to do with the words and topics that were asked for. */
function relevance(query: Query, title: string, rest: string, topics: Set<string>): number {
  const titleWords = toWords(title);
  const restWords = toWords(rest);
  const found = query.words.reduce((sum, w) =>
    sum + (titleWords.some((t) => t.startsWith(w)) ? 4 : restWords.some((t) => t.startsWith(w)) ? 1 : 0), 0);
  return found + 3 * overlap(query.topics, topics) + 2 * overlap(query.topics, topicsOf(title));
}

function passesFilters(e: EventRow, q: Query): boolean {
  if (q.freeOnly && e.cost !== 0) return false;
  if (q.paidOnly && e.cost === 0) return false;
  if (q.maxCost !== undefined && (e.cost > q.maxCost || (e.cost > 0 && (e.currency ?? 'IRT') !== 'IRT'))) return false;
  if (!q.days) return true;
  if (!e.startTime) return false;
  const start = tehranTime(e.startTime);
  const end = tehranTime(e.endTime ?? e.startTime);
  if (start.day > q.days.to || end.day < q.days.from) return false;
  return !q.eveningOnly || start.hour >= 17 || end.hour >= 18;
}

const MAX_RESULTS = 5;

/** `eventsPool` and `placesPool` must already be limited to the city that was asked for. */
export function findMatches(q: Query, eventsPool: EventRow[], placesPool: PlaceRow[], preferences: string[] = []) {
  const searching = q.topics.size > 0 || q.words.length > 0;
  const liked = topicsOf(...preferences);
  const rank = <T,>(items: T[], score: (item: T) => number, tie: (item: T) => number) => items
    .map((item) => ({ item, score: score(item), tie: tie(item) }))
    .filter((r) => !searching || r.score > 0)
    // The sort is stable, so equal events stay in order of time.
    .sort((a, b) => b.score - a.score || b.tie - a.tie)
    .slice(0, MAX_RESULTS)
    .map((r) => r.item);

  const events = rank(
    eventsPool.filter((e) => passesFilters(e, q)),
    (e) => relevance(q, e.title, `${tagsOf(e.tags)} ${e.description ?? ''} ${e.address ?? ''}`, eventTopics(e)),
    (e) => overlap(liked, eventTopics(e)),
  );
  // Places have no date or price, so those filters only make sense for events.
  const eventFilters = q.freeOnly || q.paidOnly || q.maxCost !== undefined || q.days;
  const places = q.wantsPlaces || (searching && !eventFilters && !q.wantsEvents)
    ? rank(
        placesPool,
        (p) => relevance(q, p.name, `${p.type} ${p.description ?? ''} ${p.address ?? ''}`, placeTopics(p)),
        (p) => overlap(liked, placeTopics(p)),
      )
    : [];
  return { events, places };
}

/** Says what was understood, so that a person can see why they got these results. */
export function describeQuery(q: Query): string {
  const when = q.days && (q.eveningOnly ? 'امشب' : q.days.from === q.days.to ? dayLabel(q.days.from) : `${dayLabel(q.days.from)} تا ${dayLabel(q.days.to)}`);
  return [
    q.city && `شهر ${q.city}`,
    when,
    q.freeOnly && 'رایگان',
    q.paidOnly && 'غیر رایگان',
    q.maxCost !== undefined && `حداکثر ${q.maxCost.toLocaleString('fa-IR')} تومان`,
  ].filter(Boolean).join('، ');
}

export function composeReply(q: Query, found: { events: unknown[]; places: unknown[] }): string {
  const filters = describeQuery(q);
  const suffix = filters ? ` (${filters})` : '';
  if (!found.events.length && !found.places.length) {
    return `با این مشخصات${suffix} چیزی در Mevent ثبت نشده است. شهر، روز یا موضوع دیگری را امتحان کنید.`;
  }
  if (!q.topics.size && !q.words.length && !filters && !q.wantsPlaces) return 'این‌ها نزدیک‌ترین رویدادهای پیش رو هستند. برای نتیجه دقیق‌تر، موضوع، شهر، روز یا بودجه را هم بنویسید.';
  const parts = [
    found.events.length && `${found.events.length.toLocaleString('fa-IR')} رویداد`,
    found.places.length && `${found.places.length.toLocaleString('fa-IR')} مکان`,
  ].filter(Boolean);
  return `${parts.join(' و ')} پیدا کردم${suffix}:`;
}
