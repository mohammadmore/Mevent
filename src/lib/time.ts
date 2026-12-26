// Calendar helpers pinned to Iran's time zone, used by both the server and the client,
// so "today" and "the weekend" mean the same thing regardless of where code runs.

export const APP_TIME_ZONE = 'Asia/Tehran';

const partsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: APP_TIME_ZONE,
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
  weekday: 'short', hourCycle: 'h23',
});

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function tehranParts(date: Date) {
  const p: Record<string, string> = {};
  for (const part of partsFormatter.formatToParts(date)) p[part.type] = part.value;
  return {
    year: +p.year, month: +p.month, day: +p.day,
    hour: +p.hour, minute: +p.minute, second: +p.second,
    weekday: WEEKDAYS[p.weekday],
  };
}

/** Milliseconds to add to UTC to get Tehran wall-clock time at `date`. */
function tehranOffsetMs(date: Date) {
  const p = tehranParts(date);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - date.getTime()) / 60000) * 60000;
}

/** The instant at which the Tehran calendar day containing `date` starts. */
export function startOfTehranDay(date: Date = new Date()): Date {
  const p = tehranParts(date);
  const midnightAsUtc = Date.UTC(p.year, p.month - 1, p.day);
  return new Date(midnightAsUtc - tehranOffsetMs(date));
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86400000);
}

/** [start, end) of the Tehran day containing `date`. */
export function tehranDayRange(date: Date = new Date()): [Date, Date] {
  const start = startOfTehranDay(date);
  return [start, startOfTehranDay(addDays(start, 1.5))];
}

/** [start, end) of the coming Iranian weekend (Thursday + Friday); the current one if it is under way. */
export function tehranWeekendRange(date: Date = new Date()): [Date, Date] {
  const today = startOfTehranDay(date);
  const weekday = tehranParts(date).weekday; // 0 = Sunday ... 4 = Thursday, 5 = Friday
  // Days from today to the weekend's Thursday (-1 on Friday: the weekend began yesterday).
  const offset = weekday === 5 ? -1 : (4 - weekday + 7) % 7;
  // +0.5 day keeps the arithmetic safe around any offset change before snapping to midnight.
  const start = startOfTehranDay(addDays(today, offset + 0.5));
  const end = startOfTehranDay(addDays(start, 2.5));
  return [start, end];
}

/** The instant of a Tehran wall-clock time. `month` is 1-12. */
export function fromTehran(year: number, month: number, day: number, hour = 0, minute = 0, second = 0): Date {
  const asUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  const guess = asUtc - tehranOffsetMs(new Date(asUtc));
  return new Date(asUtc - tehranOffsetMs(new Date(guess)));
}

const pad = (n: number) => String(n).padStart(2, '0');

/** "2026-05-01T18:00": how `date` reads on a clock in Tehran (the format of <input type="datetime-local">). */
export function toTehranInput(date: Date | string | null | undefined): string {
  const d = date ? new Date(date) : null;
  if (!d || isNaN(d.getTime())) return '';
  const p = tehranParts(d);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** Reads a date: with a zone ("...Z", "+03:30") as it is, without one as Tehran time. Null when it is not a date. */
export function parseTehran(value: unknown): Date | null {
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
  if (typeof value !== 'string') return null;
  const m = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?$/);
  if (m) {
    const [y, mo, d, h, mi, s] = m.slice(1).map(v => Number(v || 0));
    if (mo < 1 || mo > 12 || d < 1 || d > new Date(Date.UTC(y, mo, 0)).getUTCDate() || h > 23 || mi > 59 || s > 59) return null;
    return fromTehran(y, mo, d, h, mi, s);
  }
  const date = new Date(value);
  return isNaN(date.getTime()) ? null : date;
}

type Timed = { startTime?: Date | string | null; endTime?: Date | string | null };

/** Whether an event has finished (or, without an end time, has started). Events without a date never end. */
export function isEventOver(event: Timed, now = Date.now()): boolean {
  const end = event.endTime || event.startTime;
  return Boolean(end) && new Date(end!).getTime() < now;
}
