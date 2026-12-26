type DateInput = string | number | Date | null | undefined;

const toDate = (value: DateInput) => {
  if (value === null || value === undefined || value === '') return null;
  const date = new Date(value);
  return isNaN(date.getTime()) ? null : date;
};

/** Date and time in the Persian calendar, or null when there is no valid date. */
export function persianDateParts(value: DateInput): { datePart: string; timePart: string } | null {
  const date = toDate(value);
  if (!date) return null;
  const parts = new Intl.DateTimeFormat('fa-IR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', calendar: 'persian',
  }).formatToParts(date);
  const dict = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return {
    datePart: `${dict.weekday} ${dict.day} ${dict.month} ${dict.year}`,
    timePart: new Intl.DateTimeFormat('fa-IR', { timeStyle: 'short', calendar: 'persian' }).format(date),
  };
}

export function formatEventDate(value: DateInput): string {
  const parts = persianDateParts(value);
  return parts ? `${parts.datePart} • ${parts.timePart}` : 'زمان نامشخص';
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
