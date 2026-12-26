import express from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { config } from '../server/config.ts';
import { cache } from '../server/lib/cache.ts';
import { CircuitBreaker } from '../server/lib/circuitBreaker.ts';
import { assertCrawlable, extractText, parseCrawledEvents } from '../server/lib/crawler.ts';
import { imageExtension } from '../server/lib/uploads.ts';
import { createRateLimiter } from '../server/middleware/rateLimit.ts';
import { ticketPrices } from '../src/db/tickets.ts';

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

describe('circuit breaker', () => {
  it('opens after repeated failures and closes after a success', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const breaker = new CircuitBreaker(2, 1000);
    const fail = vi.fn(async () => { throw new Error('down'); });
    const fallback = async () => 'fallback';

    await breaker.execute(fail, fallback);
    await breaker.execute(async () => 'ok', fallback); // resets the count
    await breaker.execute(fail, fallback);
    expect(breaker.getStats().state).toBe('CLOSED');
    await breaker.execute(fail, fallback);
    expect(breaker.getStats().state).toBe('OPEN');
    expect(await breaker.execute(async () => 'ok', fallback)).toBe('fallback');
    vi.advanceTimersByTime(1001);
    expect(await breaker.execute(async () => 'ok', fallback)).toBe('ok');
    expect(breaker.getStats().state).toBe('CLOSED');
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

  it('drops unusable model output', () => {
    const json = JSON.stringify({ events: [{ title: 'a', startTime: 'soon', cost: 'free', role: 'x' }, { title: '' }, 5] });
    expect(parseCrawledEvents(json)).toEqual([
      { title: 'a', description: null, startTime: null, address: null, lat: null, lng: null, cost: 0, capacity: 100 },
    ]);
    expect(parseCrawledEvents('not json')).toEqual([]);
    expect(parseCrawledEvents('null')).toEqual([]);
  });

  it('extracts text without scripts', () => {
    expect(extractText('<body><script>x()</script><p>سلام   دنیا</p></body>')).toBe('سلام دنیا');
  });
});

it('detects images by content', () => {
  expect(imageExtension(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg">'))).toBeNull();
  expect(imageExtension(Buffer.from('GIF89a......'))).toBe('.gif');
  expect(imageExtension(Buffer.from('RIFF0000WEBP'))).toBe('.webp');
});

it('discounts the second ticket by 10%', () => {
  expect(ticketPrices(1000, false)).toEqual([1000]);
  expect(ticketPrices(1000, true)).toEqual([1000, 900]);
});
