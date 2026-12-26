import { describe, expect, it } from 'vitest';
import type { EventRow, PlaceRow } from '../src/db/catalog.ts';
import { findMatches, parseQuery } from '../server/lib/finder.ts';
import { buildPlan, tripDays } from '../server/lib/tripPlanner.ts';

const now = new Date('2026-12-26T12:00:00Z'); // Saturday afternoon in Tehran
const cities = ['تهران', 'شیراز', 'رشت', 'عباس', 'بندر عباس'];
const parse = (text: string) => parseQuery(text, cities, now);
const event = (id: number, title: string, startTime: string | null, over: Partial<EventRow> = {}) =>
  ({ id, title, startTime: startTime && new Date(startTime), endTime: null, cost: 0, tags: [], ...over }) as EventRow;
const place = (id: number, name: string, type: string, over: Partial<PlaceRow> = {}) => ({ id, name, type, ...over }) as PlaceRow;

describe('reading a request', () => {
  it('finds the city only as a whole word', () => {
    expect(parse('کنسرت در شيراز؟').city).toBe('شیراز');
    expect(parse('رشته کوه').city).toBeUndefined();
    expect(parse('بندر عباس').city).toBe('بندر عباس');
  });
  it('understands days', () => {
    expect(parse('آخر هفته').days).toEqual({ from: '2026-12-31', to: '2027-01-01' });
    expect(parse('پنج‌شنبه').days).toEqual({ from: '2026-12-31', to: '2026-12-31' });
    expect(parse('یک‌شنبه').days).toEqual({ from: '2026-12-27', to: '2026-12-27' });
    expect(parse('پس‌فردا').days).toEqual({ from: '2026-12-28', to: '2026-12-28' });
    expect(parseQuery('امروز', cities, new Date('2026-12-26T21:00:00Z')).days?.from).toBe('2026-12-27');
  });
  it('understands prices', () => {
    expect(parse('تئاتر زیر ۲۰۰ هزار تومان').maxCost).toBe(200_000);
    expect(parse('تا ۵ میلیون').maxCost).toBe(5_000_000);
    expect(parse('تا ۵ عصر').maxCost).toBeUndefined();
    expect(parse('برنامه‌های رایگان').freeOnly).toBe(true);
  });
  it('separates topics from other words', () => {
    const q = parse('سلام، یه نمایشگاه نقاشی از کمال‌الملک میخوام');
    expect([...q.topics]).toEqual(['art']);
    expect(q.words).toEqual(['کمال', 'الملک']);
  });
});

it('ranks by the request, then by the interests of the user', () => {
  const pool = [event(1, 'فوتبال', '2026-12-27T10:00:00Z'), event(2, 'کنسرت', '2026-12-28T17:00:00Z'), event(3, 'جلسه', null)];
  const ids = (text: string, prefs: string[] = []) => findMatches(parse(text), pool, [], prefs).events.map((e) => e.id);
  expect(ids('سلام')).toEqual([1, 2, 3]);
  expect(ids('سلام', ['#موسیقی'])).toEqual([2, 1, 3]);
  expect(ids('موزیک موسیقی')).toEqual([2]);
  expect(ids('فردا')).toEqual([1]);
});

describe('trip planner', () => {
  const input = { city: 'شیراز', startDate: '2027-01-01', endDate: '2027-01-02', preferences: ['#موسیقی_و_کنسرت'], tripStyle: 'دوستانه' };

  it('covers the dates that were asked for, up to ten days', () => {
    expect(tripDays('2027-01-01', '2027-01-03', now)).toEqual(['2027-01-01', '2027-01-02', '2027-01-03']);
    expect(tripDays(undefined, undefined, now)).toHaveLength(3);
    expect(tripDays('2027-01-01', '2027-03-01', now)).toHaveLength(10);
    expect(tripDays('2020-01-01', '2020-01-02', now)).toEqual(['2026-12-26']);
  });
  it('puts events at their own time and never repeats or opens a closed place', () => {
    const plan = buildPlan(input, [
      event(1, 'کارگاه', '2027-01-01T16:30:00Z'), event(2, 'کنسرت', '2027-01-01T17:00:00Z'), event(3, 'دیرتر', '2027-02-01T17:00:00Z'),
    ], [
      place(1, 'کافه شب', 'کافه', { workingHours: '18:00 تا 23:00' }),
      // Friday 2027-01-01 is its weekly holiday.
      place(2, 'موزه', 'موزه', { workingHours: '{"type":"regular","slots":[{"openTime":"09:00","closeTime":"13:00"}]}', holidays: '[5]' }),
    ], now);
    expect(plan.days[0].evening.relatedEventId).toBe(2);
    expect(plan.days[0].morning).toMatchObject({ title: 'وقت آزاد', relatedPlaceId: null });
    expect(plan.days[1].morning.relatedPlaceId).toBe(2);
    expect(plan.days[1].evening.relatedPlaceId).toBe(1);
    expect(plan.events.map((e) => e.id)).toEqual([2]);
    expect(plan.days.flatMap((d) => [d.morning, d.afternoon, d.evening]).filter((a) => a.relatedPlaceId === 2)).toHaveLength(1);
  });
});
