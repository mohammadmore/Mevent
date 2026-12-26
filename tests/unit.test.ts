import express from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { config } from '../server/config.ts';
import { cache } from '../server/lib/cache.ts';
import { assertCrawlable, extractEvents, findDate } from '../server/lib/crawler.ts';
import { createRateLimiter } from '../server/middleware/rateLimit.ts';
import { normalizeIdentifier } from '../src/lib/identifiers.ts';
import { cancelHours, ticketPrices } from '../src/db/tickets.ts';

afterEach(() => vi.useRealTimers());

describe('rate limiter', () => {
  const app = express();
  app.use(createRateLimiter(3 / config.rateLimitFactor));
  app.use((_req, res) => {
    res.send('ok');
  });

  it('counts all paths together and ignores a forged X-Forwarded-For', async () => {
    const statuses = [];
    for (let i = 0; i < 4; i++) {
      statuses.push((await request(app).get(`/events/${i}`).set('X-Forwarded-For', `10.0.0.${i}`)).status);
    }
    expect(statuses).toEqual([200, 200, 200, 429]);
  });
});

describe('cache', () => {
  it('counts what it evicts', () => {
    cache.set('a', 1, 1000);
    cache.set('b', 2, 1000);
    const before = cache.stats.evictions;
    cache.clear();
    expect(cache.stats.evictions - before).toBe(2);
  });
});

describe('crawler', () => {
  it('allows listed hosts and their subdomains only', () => {
    expect(assertCrawlable('https://www.evand.com/events').hostname).toBe('www.evand.com');
    for (const url of ['https://notevand.com', 'https://evand.com.evil.io', 'https://user:pw@evand.com', 'https://evand.com:8443', 'ftp://evand.com', 'x']) {
      expect(() => assertCrawlable(url)).toThrow();
    }
  });

  const now = new Date('2026-12-26T12:00:00Z');
  const base = new URL('https://evand.com/list');

  it('reads schema.org events, converts rials and skips past or broken ones', () => {
    const page = (json: string) => `<script type="application/ld+json">${json}</script>`;
    const html = page('{broken') + page(JSON.stringify({ '@graph': [
      { '@type': 'MusicEvent', name: 'کنسرت &amp; آواز', startDate: '2027-01-02T20:00:00+03:30', url: 'https://evand.com/e/1',
        location: { name: 'تالار وحدت', geo: { latitude: '35.7', longitude: 51.4 } }, offers: [{ price: '3500000', priceCurrency: 'IRR' }] },
      { '@type': 'Event', name: 'قدیمی', startDate: '2020-01-01' },
      { '@type': 'Event', name: '', startDate: '2027-01-01' },
      { '@type': 'Event', name: 'بد', url: 'javascript:alert(1)' },
    ] }));
    const events = extractEvents(html, base, now);
    expect(events.map((e) => e.title)).toEqual(['کنسرت & آواز', 'بد']);
    expect(events[0]).toMatchObject({ cost: 350_000, lat: 35.7, address: 'تالار وحدت', ticketUrl: 'https://evand.com/e/1' });
    expect(events[1].ticketUrl).toBeNull();
  });

  it('takes a day without a time as the whole day in Tehran', () => {
    const list = [{ startDate: '2027-01-02', endDate: '2027-01-04' }, { startDate: '2027-01-05' }, { startDate: '2027-01-06T18:00' }];
    const json = JSON.stringify(list.map((e, i) => ({ '@type': 'Event', name: `رویداد ${i}`, ...e })));
    const events = extractEvents(`<script type="application/ld+json">${json}</script>`, base, now);
    expect(events.map((e) => [e.startTime?.toISOString(), e.endTime?.toISOString()])).toEqual([
      ['2027-01-01T20:30:00.000Z', '2027-01-04T20:29:00.000Z'],
      ['2027-01-04T20:30:00.000Z', '2027-01-05T20:29:00.000Z'],
      ['2027-01-06T14:30:00.000Z', undefined],
    ]);
  });

  it('falls back to rows that have a name and a date', () => {
    const html = `<ul><li>منو</li></ul><table><tr><th>عنوان</th><th>تاریخ</th></tr>
      <tr><td><a href="/x">نمایشگاه کتاب</a></td><td>تهران</td><td>۱۲ تا ۱۵ دی ۱۴۰۵</td></tr>
      <tr><td>نمایشگاه گل</td><td>1405/10/20</td></tr></table>`;
    const events = extractEvents(html, base, now);
    expect(events.map((e) => [e.title, e.startTime?.toISOString(), e.ticketUrl])).toEqual([
      ['نمایشگاه کتاب', '2027-01-01T20:30:00.000Z', 'https://evand.com/x'],
      ['نمایشگاه گل', '2027-01-09T20:30:00.000Z', null],
    ]);
    expect(extractEvents('<p>بدون رویداد</p>', base, now)).toEqual([]);
    expect(findDate('1405/13/40')).toBeNull();
  });
});

it('stores one form of each identifier, however it was typed', () => {
  for (const typed of ['09123456789', '۰۹۱۲۳۴۵۶۷۸۹', '+98 912 345 6789', '0098-912-3456789', '9123456789']) {
    expect(normalizeIdentifier(typed)).toBe('+989123456789');
  }
  expect(normalizeIdentifier(' A@B.Co ')).toBe('a@b.co');
  expect(normalizeIdentifier('Ali_12')).toBe('ali_12');
  for (const bad of ['a@b', 'a b@c.d', '0211234567', 'علی', '12', '']) expect(normalizeIdentifier(bad)).toBeNull();
});

it('reads the deadline for returning a ticket from the event', () => {
  const policy = (option: string) => cancelHours({ cancellationPolicy: { hasFeature: true, option } });
  expect([cancelHours(null), policy('غیرقابل لغو'), policy('لغو تا ۴۸ ساعت قبل'), policy('لغو تا ۲۴ ساعت قبل')]).toEqual([0, null, 48, 24]);
});

it('discounts the second ticket by 10%', () => {
  expect(ticketPrices(1000, false)).toEqual([1000]);
  expect(ticketPrices(1000, true)).toEqual([1000, 900]);
});
