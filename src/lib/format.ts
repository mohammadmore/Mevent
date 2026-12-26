type DateInput = string | number | Date | null | undefined;

const toDate = (value: DateInput) => {
  if (value === null || value === undefined || value === '') return null;
  const date = new Date(value);
  return isNaN(date.getTime()) ? null : date;
};

const TEHRAN_MINUTES = 210;

/**
 * Event times are Tehran times, wherever the reader is. These two convert to and
 * from a Date whose *local* fields show the Tehran clock, as date pickers need.
 */
export const toTehranClock = (date: Date) => new Date(date.getTime() + (TEHRAN_MINUTES + date.getTimezoneOffset()) * 60_000);
export const fromTehranClock = (clock: Date) => new Date(clock.getTime() - (TEHRAN_MINUTES + clock.getTimezoneOffset()) * 60_000);

const timeFormat = new Intl.DateTimeFormat('fa-IR', { timeStyle: 'short', calendar: 'persian', timeZone: 'Asia/Tehran' });
const MIDNIGHT = timeFormat.format(new Date('2024-01-01T00:00:00+03:30'));

/** Date and time in the Persian calendar, or null when there is no valid date. The time is empty at midnight: only the day is known. */
export function persianDateParts(value: DateInput): { datePart: string; timePart: string } | null {
  const date = toDate(value);
  if (!date) return null;
  const parts = new Intl.DateTimeFormat('fa-IR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', calendar: 'persian', timeZone: 'Asia/Tehran',
  }).formatToParts(date);
  const dict = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const time = timeFormat.format(date);
  return {
    datePart: `${dict.weekday} ${dict.day} ${dict.month} ${dict.year}`,
    timePart: time === MIDNIGHT ? '' : time,
  };
}

export function formatEventDate(value: DateInput): string {
  const parts = persianDateParts(value);
  return parts ? [parts.datePart, parts.timePart].filter(Boolean).join(' • ') : 'زمان نامشخص';
}

/** `fuzzyTime` is either plain text or JSON with a `label`. */
export function fuzzyTimeLabel(fuzzyTime: string | null | undefined): string {
  if (!fuzzyTime) return '';
  if (!fuzzyTime.startsWith('{')) return fuzzyTime;
  try {
    return JSON.parse(fuzzyTime).label ?? '';
  } catch {
    return '';
  }
}

/** When an event happens: its approximate time when it has one, otherwise the exact date. */
export const eventTimeLabel = (event: { fuzzyTime?: string | null; startTime?: DateInput }) =>
  fuzzyTimeLabel(event.fuzzyTime) || formatEventDate(event.startTime);

/** Makes a site address that was typed without a scheme clickable. */
export const externalUrl = (url: string) => (/^https?:\/\//i.test(url) ? url : `https://${url}`);

const EARTH_DIAMETER_KM = 12742;
export function distanceLabel(lat1?: number | null, lng1?: number | null, lat2?: number | null, lng2?: number | null) {
  if (lat1 == null || lng1 == null || lat2 == null || lng2 == null) return null;
  const rad = Math.PI / 180;
  const a = 0.5 - Math.cos((lat2 - lat1) * rad) / 2 +
    (Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * (1 - Math.cos((lng2 - lng1) * rad))) / 2;
  const km = EARTH_DIAMETER_KM * Math.asin(Math.sqrt(a));
  return km < 1 ? `${Math.round(km * 1000)} متر` : `${km.toFixed(1)} کیلومتر`;
}
