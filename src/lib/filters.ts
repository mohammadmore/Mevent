import type { Event } from '../types';
import { toTehranClock } from './format';

export type PriceFilter = 'all' | 'free' | 'paid';
export type DateFilter = 'all' | 'today' | 'weekend';

/** Makes Arabic and Persian keyboards match: ي/ی, ك/ک, and half-spaces. */
export const normalizeText = (text: string) =>
  text.replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/\u200c/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

export function matchesText(query: string, ...fields: (string | null | undefined)[]): boolean {
  const needle = normalizeText(query);
  return !needle || fields.some((field) => field && normalizeText(field).includes(needle));
}

const THURSDAY = 4;
const FRIDAY = 5;

export function matchesFilters(event: Pick<Event, 'cost' | 'startTime'>, price: PriceFilter, date: DateFilter, time = new Date()): boolean {
  if (price === 'free' && event.cost !== 0) return false;
  if (price === 'paid' && event.cost === 0) return false;
  if (date === 'all') return true;
  if (!event.startTime) return false;
  const start = toTehranClock(new Date(event.startTime));
  const now = toTehranClock(time);
  if (date === 'today') return start.toDateString() === now.toDateString();
  // The coming (or current) weekend: Thursday and Friday in Iran.
  const thursday = new Date(now);
  const daysLeft = now.getDay() === FRIDAY ? -1 : (THURSDAY - now.getDay() + 7) % 7;
  thursday.setDate(now.getDate() + daysLeft);
  thursday.setHours(0, 0, 0, 0);
  const saturday = new Date(thursday);
  saturday.setDate(thursday.getDate() + 2);
  return start >= thursday && start < saturday;
}
