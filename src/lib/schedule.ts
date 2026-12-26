/** Opening hours as the forms edit them. Stored as JSON in `places.workingHours`. */
export interface TimeSlot {
  openTime: string;
  closeTime: string;
}
export interface DaySchedule {
  dayOfWeek: number;
  isClosed: boolean;
  timeSlots: TimeSlot[];
}
export type Schedule =
  | { type: 'regular'; slots: TimeSlot[] }
  | { type: 'variable'; days: DaySchedule[] };

export const DAYS_OF_WEEK = [
  { value: 6, label: 'شنبه' },
  { value: 0, label: 'یکشنبه' },
  { value: 1, label: 'دوشنبه' },
  { value: 2, label: 'سه‌شنبه' },
  { value: 3, label: 'چهارشنبه' },
  { value: 4, label: 'پنج‌شنبه' },
  { value: 5, label: 'جمعه' },
];

const toPersianDigits = (text: string) => text.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);

function parseJson(raw: string | null | undefined): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null; // free text such as «۸ صبح تا ۱۱ شب»
  }
}

/** Null when the hours are missing or written as free text. */
export function parseSchedule(raw: string | null | undefined): Schedule | null {
  const value = parseJson(raw);
  // Older rows hold just the array of slots.
  if (Array.isArray(value)) return { type: 'regular', slots: value };
  const schedule = value as Schedule | null;
  if (schedule?.type === 'regular' && Array.isArray(schedule.slots)) return schedule;
  if (schedule?.type === 'variable' && Array.isArray(schedule.days)) return schedule;
  return null;
}

export function parseHolidays(raw: string | null | undefined): number[] {
  const value = parseJson(raw);
  return Array.isArray(value) ? value.filter((d) => typeof d === 'number') : [];
}

const formatSlots = (slots: TimeSlot[]) => slots.map((s) => `${s.openTime} تا ${s.closeTime}`).join('، ');
const dayLabel = (day: number) => DAYS_OF_WEEK.find((d) => d.value === day)?.label ?? '';

export function formatSchedule(schedule: Schedule): string {
  if (schedule.type === 'regular') return toPersianDigits(formatSlots(schedule.slots));
  return toPersianDigits(
    schedule.days.map((d) => `${dayLabel(d.dayOfWeek)}: ${d.isClosed ? 'تعطیل' : formatSlots(d.timeSlots)}`).join(' | '),
  );
}

/** Opening hours for people to read, whichever way they are stored. */
export function formatWorkingHours(raw: string | null | undefined, holidays?: string | null): string {
  const schedule = parseSchedule(raw);
  const hours = schedule ? formatSchedule(schedule) : raw || '';
  const closed = schedule?.type === 'regular' ? parseHolidays(holidays).map(dayLabel).filter(Boolean) : [];
  return closed.length ? `${hours} (تعطیل: ${closed.join('، ')})` : hours;
}

const toHour = (time: string) => {
  const [h, m = 0] = time.split(':').map(Number);
  return h + m / 60;
};

/** Reads «۸:۳۰ صبح تا ۱۱ شب» and similar. */
function parseFreeText(raw: string): [number, number][] {
  const text = raw.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  if (/24\s*ساعت/.test(text)) return [[0, 24]];
  const times = [...text.matchAll(/(\d{1,2})(?::(\d{2}))?\s*(صبح|بامداد|ظهر|عصر|شب)?/g)].map(([, h, m, period]) => {
    let hour = Number(h);
    if ((period === 'عصر' || period === 'ظهر') && hour < 12) hour += 12;
    // «۱ شب» is after midnight, «۱۱ شب» is before it.
    if (period === 'شب') hour = hour === 12 ? 0 : hour >= 6 && hour < 12 ? hour + 12 : hour;
    return hour + Number(m ?? 0) / 60;
  });
  return times.length >= 2 ? [[times[0], times[times.length - 1]]] : [];
}

/** Whether a place is open at a moment, or null when its hours are unknown. */
export function isOpenAt(raw: string | null | undefined, holidays: string | null | undefined, at: Date): boolean | null {
  if (!raw) return null;
  const schedule = parseSchedule(raw);
  const day = at.getDay();
  let ranges: [number, number][];
  if (!schedule) {
    ranges = parseFreeText(raw);
    if (!ranges.length) return null;
  } else if (schedule.type === 'regular') {
    if (parseHolidays(holidays).includes(day)) return false;
    ranges = schedule.slots.map((s) => [toHour(s.openTime), toHour(s.closeTime)]);
  } else {
    const today = schedule.days.find((d) => d.dayOfWeek === day);
    if (!today || today.isClosed) return false;
    ranges = today.timeSlots.map((s) => [toHour(s.openTime), toHour(s.closeTime)]);
  }
  const hour = at.getHours() + at.getMinutes() / 60;
  // A range that ends at or before its start runs past midnight.
  return ranges.some(([open, close]) => (open < close ? hour >= open && hour < close : hour >= open || hour < close));
}
