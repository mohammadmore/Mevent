/** The server may run in any time zone (Cloud Run uses UTC); people mean Tehran time. */
const fields = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
});

/** The calendar day (YYYY-MM-DD, which also sorts by time) and hour in Tehran. */
export function tehranTime(date: Date): { day: string; hour: number } {
  const part = Object.fromEntries(fields.formatToParts(date).map((p) => [p.type, p.value]));
  return { day: `${part.year}-${part.month}-${part.day}`, hour: Number(part.hour) };
}

export function addDays(day: string, count: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

/** 0 is Sunday, as in `Date.getDay`. */
export const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();

/** For example «پنج‌شنبه ۱۰ دی». */
export const dayLabel = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('fa-IR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
