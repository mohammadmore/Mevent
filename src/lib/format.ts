import { APP_TIME_ZONE } from './time';
import { PLACE_TYPE_LABELS } from './moods';

// Display helpers. Dates are always shown in Iran time (Asia/Tehran), regardless of the
// device's time zone, so an event's time reads the same for every visitor.

export const pNum = (n: unknown) => (n === null || n === undefined ? '' : String(n).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[+d]));

const dateParts = new Intl.DateTimeFormat('fa-IR', { timeZone: APP_TIME_ZONE, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', calendar: 'persian' });
const timeFormat = new Intl.DateTimeFormat('fa-IR', { timeZone: APP_TIME_ZONE, hour: '2-digit', minute: '2-digit', calendar: 'persian' });
const shortDate = new Intl.DateTimeFormat('fa-IR', { timeZone: APP_TIME_ZONE, day: 'numeric', month: 'long', calendar: 'persian' });
const relativeFormat = new Intl.RelativeTimeFormat('fa', { numeric: 'auto' });

function toDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

export function formatDateParts(value: string | Date | null | undefined) {
  const d = toDate(value);
  if (!d) return { datePart: '', timePart: '' };
  const dict = Object.fromEntries(dateParts.formatToParts(d).map(p => [p.type, p.value]));
  return { datePart: `${dict.weekday} ${dict.day} ${dict.month} ${dict.year}`, timePart: timeFormat.format(d) };
}

export function formatEventDate(value: string | Date | null | undefined) {
  const { datePart, timePart } = formatDateParts(value);
  return datePart ? `${datePart} • ${timePart}` : 'زمان نامشخص';
}

/** When an event ends, next to its start: only the time on the same Tehran day. */
export function formatEnd(start: string | Date | null | undefined, end: string | Date | null | undefined) {
  const to = formatDateParts(end);
  if (!to.datePart) return '';
  return to.datePart === formatDateParts(start).datePart ? `تا ساعت ${to.timePart}` : `تا ${to.datePart}، ساعت ${to.timePart}`;
}

export function formatShortDate(value: string | Date | null | undefined) {
  const d = toDate(value);
  return d ? shortDate.format(d) : '';
}

/** "Every Friday" style events store a label instead of a fixed start time. */
export function fuzzyTimeLabel(fuzzyTime: string | null | undefined): string | null {
  if (!fuzzyTime) return null;
  if (fuzzyTime.startsWith('{')) {
    try { return JSON.parse(fuzzyTime).label || null; } catch { return fuzzyTime; }
  }
  return fuzzyTime;
}

export function eventTimeLabel(event: { startTime?: string | Date | null; fuzzyTime?: string | null }) {
  return fuzzyTimeLabel(event.fuzzyTime) || (event.startTime ? formatEventDate(event.startTime) : 'زمان نامشخص');
}

export function formatDistance(km: number | null | undefined) {
  if (km === null || km === undefined || !isFinite(km)) return null;
  return km < 1 ? `${pNum(Math.round(km * 1000))} متر` : `${pNum(km.toFixed(1))} کیلومتر`;
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const p = Math.PI / 180;
  const a = 0.5 - Math.cos((lat2 - lat1) * p) / 2 + Math.cos(lat1 * p) * Math.cos(lat2 * p) * (1 - Math.cos((lon2 - lon1) * p)) / 2;
  return 12742 * Math.asin(Math.sqrt(a));
}

export function timeAgo(value: string | Date | null | undefined) {
  const d = toDate(value);
  if (!d) return '';
  const seconds = Math.round((d.getTime() - Date.now()) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 60) return relativeFormat.format(Math.round(seconds), 'second');
  if (abs < 3600) return relativeFormat.format(Math.round(seconds / 60), 'minute');
  if (abs < 86400) return relativeFormat.format(Math.round(seconds / 3600), 'hour');
  return relativeFormat.format(Math.round(seconds / 86400), 'day');
}

const CURRENCY_LABELS: Record<string, string> = { IRT: 'تومان', IRR: 'ریال', USD: 'دلار', EUR: 'یورو' };

/** An exact amount in the event's own currency ("۲۰ دلار"); without a currency, toman. */
export function formatMoney(amount: number, currency?: string | null) {
  return `${pNum(amount.toLocaleString('en-US'))} ${CURRENCY_LABELS[currency || 'IRT'] || currency}`;
}

export const formatToman = (amount: number) => formatMoney(amount);

/** Price as a quiet aside ("مجانی", "۶۰ هزار تومان"), for cards where the plan matters more than the cost. */
export function softPrice(cost: number, currency?: string | null) {
  if (!cost) return 'مجانی';
  if (currency === 'IRR') cost /= 10;
  else if (currency && currency !== 'IRT') return formatMoney(cost, currency);
  if (cost < 1000) return formatMoney(cost);
  if (cost < 999_500) return `${pNum(Math.round(cost / 1000))} هزار تومان`;
  return `${pNum(parseFloat((cost / 1_000_000).toFixed(1)))} میلیون تومان`;
}

/** "CAFE" → "کافه" (unknown types stay as they are). */
export function placeTypeLabel(type: string | null | undefined) {
  return (type && PLACE_TYPE_LABELS[type]) || type || '';
}

/** Opening hours text ("08:00 تا 23:00") with Persian digits. */
export function hoursLabel(hours: string | null | undefined) {
  return hours ? pNum(hours) : '';
}
