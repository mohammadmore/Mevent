import { describe, expect, it } from 'vitest';
import { attendeesCsv } from '../src/lib/attendees.ts';
import { matchesFilters, matchesText } from '../src/lib/filters.ts';
import { eventTimeLabel, externalUrl, formatEventDate, fromTehranClock, fuzzyTimeLabel, persianDateParts, toTehranClock } from '../src/lib/format.ts';
import { formatWorkingHours, isOpenAt } from '../src/lib/schedule.ts';

// 2026-12-26 is a Saturday.
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute);

describe('opening hours', () => {
  const regular = JSON.stringify({ type: 'regular', slots: [{ openTime: '10:00', closeTime: '02:00' }] });

  it('handles ranges past midnight and weekly holidays', () => {
    expect(isOpenAt(regular, null, at(26, 23))).toBe(true);
    expect(isOpenAt(regular, null, at(26, 1))).toBe(true);
    expect(isOpenAt(regular, null, at(26, 5))).toBe(false);
    expect(isOpenAt(regular, '[6]', at(26, 12))).toBe(false);
  });
  it('reads free text and reports unknown hours as null', () => {
    expect(isOpenAt('۸:۳۰ صبح تا ۱۱ شب', null, at(26, 22))).toBe(true);
    expect(isOpenAt('۸:۳۰ صبح تا ۱۱ شب', null, at(26, 8))).toBe(false);
    expect(isOpenAt('هماهنگی تلفنی', null, at(26, 12))).toBeNull();
    expect(isOpenAt(null, null, at(26, 12))).toBeNull();
  });
  it('formats every stored form for people', () => {
    expect(formatWorkingHours(regular, '[5]')).toBe('۱۰:۰۰ تا ۰۲:۰۰ (تعطیل: جمعه)');
    expect(formatWorkingHours('۸ تا ۱۰')).toBe('۸ تا ۱۰');
    expect(formatWorkingHours(null)).toBe('');
  });
});

describe('dates and links', () => {
  it('never throws on missing or broken values', () => {
    expect(persianDateParts(null)).toBeNull();
    expect(persianDateParts('nonsense')).toBeNull();
    expect(fuzzyTimeLabel('{broken')).toBe('');
    expect(eventTimeLabel({ startTime: null })).toBe('زمان نامشخص');
    expect(eventTimeLabel({ fuzzyTime: '{"label":"اواسط پاییز"}', startTime: at(26, 9) })).toBe('اواسط پاییز');
  });
  it('only adds a scheme when there is none', () => {
    expect(externalUrl('example.com')).toBe('https://example.com');
    expect(externalUrl('http://example.com')).toBe('http://example.com');
  });
});

describe('Tehran time', () => {
  it('is shown and entered wherever the reader is', () => {
    expect(persianDateParts('2026-12-31T20:00:00Z')).toEqual({ datePart: 'پنجشنبه ۱۰ دی ۱۴۰۵', timePart: '۲۳:۳۰' });
    const moment = new Date('2026-12-31T20:15:00Z');
    expect(toTehranClock(moment).getHours()).toBe(23);
    expect(fromTehranClock(toTehranClock(moment))).toEqual(moment);
  });
  it('shows no hour when only the day is known', () => {
    expect(formatEventDate('2026-12-31T00:00:00+03:30')).toBe('پنجشنبه ۱۰ دی ۱۴۰۵');
  });
});

describe('filters', () => {
  // The same clock, but in Tehran and not in the zone of the machine that runs the test.
  const at = (day: number, hour: number) => new Date(`2026-12-${day}T${hour}:00:00+03:30`);

  it('matches Arabic and Persian letters', () => expect(matchesText('كافي', 'کافی‌شاپ')).toBe(true));
  it('counts Thursday and Friday as the weekend', () => {
    const weekend = (day: number, now: Date) => matchesFilters({ cost: 0, startTime: at(day, 18) }, 'all', 'weekend', now);
    expect([30, 31].map((d) => weekend(d, at(26, 12)))).toEqual([false, true]);
    expect(weekend(24, at(25, 12))).toBe(true); // on Friday, yesterday still belongs to this weekend
    expect(weekend(26, at(25, 12))).toBe(false);
  });
});

describe('attendee export', () => {
  it('escapes quotes and disarms formulas', () => {
    const csv = attendeesCsv([{ userId: 1, name: '=HYPERLINK("x")', code: 'ABC', amount: 0, createdAt: null, checkedInAt: null, ticketId: 1 }]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""x"")","ABC","0",""`);
  });
});
