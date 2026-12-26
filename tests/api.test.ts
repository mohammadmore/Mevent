import fs from 'fs';
import path from 'path';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.ts';
import { cache } from '../server/lib/cache.ts';
import { db, pool } from '../src/db/index.ts';
import { runMigrations } from '../src/db/migrate.ts';
import { events, interactions, places, tickets, users } from '../src/db/schema.ts';

// Token "alice" stands for the verified Firebase user alice@example.com.
const app = createApp({
  verifyToken: async (token) => {
    if (token === 'invalid') throw new Error('bad token');
    return { uid: `uid-${token}`, email: `${token}@example.com`, email_verified: token !== 'unverified', name: token };
  },
});

type Method = 'get' | 'post' | 'put' | 'delete';
const call = (method: Method, url: string, token?: string, body?: object) => {
  const req = request(app)[method](`/api${url}`);
  if (token) req.set('Authorization', `Bearer ${token}`);
  return body ? req.send(body) : req;
};
const signIn = async (token: string) => (await call('post', '/auth/sync', token)).body.data as typeof users.$inferSelect;

const DAY = 24 * 60 * 60 * 1000;
let alice: typeof users.$inferSelect; // plain user
let olga: typeof users.$inferSelect; // organizer
let boss: typeof users.$inferSelect; // admin

async function newEvent(over: Partial<typeof events.$inferInsert> = {}) {
  const [event] = await db.insert(events)
    .values({ title: 'رویداد', organizerId: olga.id, startTime: new Date(Date.now() + DAY), ...over }).returning();
  cache.clear();
  return event;
}

beforeAll(async () => {
  if (!process.env.SQL_DB_NAME?.includes('test')) throw new Error('Refusing to run against a non-test database');
  await runMigrations();
});
beforeEach(async () => {
  await db.execute(sql`TRUNCATE users, events, places, chains, flows, vibes, hubs, settings, interactions, tickets, point_awards, hub_follows RESTART IDENTITY CASCADE`);
  cache.clear();
  alice = await signIn('alice');
  await signIn('olga');
  olga = (await call('post', '/users/me/organizer', 'olga')).body.data;
  boss = await signIn('boss');
});
afterAll(() => pool.end());

describe('authentication', () => {
  it('assigns roles from verified claims only', async () => {
    expect([alice.role, olga.role, boss.role]).toEqual(['USER', 'ORGANIZER', 'ADMIN']);
    const res = await call('post', '/auth/sync', 'mallory', { email: 'boss@example.com', role: 'ADMIN' });
    expect(res.body.data).toMatchObject({ role: 'USER', email: 'mallory@example.com' });
  });

  it('rejects an invalid token even on public routes', async () => {
    expect((await call('get', '/events/nearby', 'invalid')).status).toBe(401);
  });

  it('keeps the name chosen in the profile after signing in again', async () => {
    await call('put', `/users/${alice.id}/profile`, 'alice', { name: 'آلیس' });
    expect((await signIn('alice')).name).toBe('آلیس');
  });

  it.each([
    ['get', '/admin/users'], ['get', '/admin/stats'], ['get', '/admin/cache'], ['delete', '/admin/cache'],
    ['put', '/admin/settings'], ['put', '/admin/users/1/role'], ['get', '/admin/places'],
    ['post', '/jobs/crawler'], ['get', '/jobs/x'], ['post', '/crawler/run'], ['get', '/health/metrics'],
  ] as [Method, string][])('%s %s is for admins only', async (method, url) => {
    expect((await call(method, url)).status).toBe(401);
    expect((await call(method, url, 'alice')).status).toBe(403);
    expect((await call(method, url, 'olga')).status).toBe(403);
    expect([401, 403]).not.toContain((await call(method, url, 'boss')).status);
  });

  it('rewards the inviter once per new account', async () => {
    for (let i = 0; i < 2; i++) await call('post', '/auth/sync', 'newbie', { ref: alice.id });
    await call('post', '/auth/sync', 'olga', { ref: alice.id });
    await call('post', '/auth/sync', 'other', { ref: 'nonsense' });
    expect((await call('get', `/users/${alice.id}/profile`, 'alice')).body.data.points).toBe(50);
  });

  it('does not let users promote themselves to admin', async () => {
    expect((await call('put', `/admin/users/${alice.id}/role`, 'alice', { role: 'ADMIN' })).status).toBe(403);
    const upgraded = await call('post', '/users/me/organizer', 'alice', { role: 'ADMIN' });
    expect(upgraded.body.data.role).toBe('ORGANIZER');
  });
});

describe('privacy', () => {
  it('hides contact details from other people', async () => {
    const other = (await call('get', `/users/${olga.id}/profile`, 'alice')).body.data;
    for (const key of ['email', 'phone', 'uid', 'lat', 'lng', 'preferences']) expect(other).not.toHaveProperty(key);
    expect((await call('get', `/users/${alice.id}/profile`, 'alice')).body.data.email).toBe('alice@example.com');

    await newEvent();
    const pages = await Promise.all(['/users/leaderboard', '/organizers', '/events/nearby', '/events/recommendations'].map((u) => call('get', u)));
    for (const page of pages) expect(JSON.stringify(page.body)).not.toContain('@example.com');
  });

  it("blocks access to another user's data", async () => {
    for (const p of ['tickets', 'saved', 'rsvped']) {
      expect((await call('get', `/users/${olga.id}/${p}`)).status).toBe(401);
      expect((await call('get', `/users/${olga.id}/${p}`, 'alice')).status).toBe(403);
    }
    expect((await call('put', `/users/${olga.id}/profile`, 'alice', { name: 'x' })).status).toBe(403);
    expect((await call('put', `/users/${olga.id}/preferences`, 'alice', { preferences: [] })).status).toBe(403);
  });
});

describe('events', () => {
  it('needs an organizer and always uses the caller as owner', async () => {
    expect((await call('post', '/events', 'alice', { title: 't' })).status).toBe(403);
    const res = await call('post', '/events', 'olga', { title: 't', organizerId: boss.id, source: 'CRAWLER', id: 999, location: { address: 'a', lat: 35, lng: 51 } });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ organizerId: olga.id, source: 'UGC', address: 'a', lat: 35 });
    expect(res.body.data.id).not.toBe(999);
  });

  it('only lets the owner or an admin edit, and ignores protected fields', async () => {
    const event = await newEvent();
    await signIn('rival');
    await call('post', '/users/me/organizer', 'rival');
    expect((await call('put', `/events/${event.id}`, 'rival', { title: 'x' })).status).toBe(403);
    expect((await call('delete', `/events/${event.id}`, 'rival')).status).toBe(403);

    expect((await call('put', `/events/${event.id}`, 'olga', { title: 'new', organizerId: alice.id, source: 'CRAWLER' })).status).toBe(200);
    const [row] = await db.select().from(events);
    expect(row).toMatchObject({ title: 'new', organizerId: olga.id, source: 'UGC' });
    expect((await call('put', `/events/${event.id}`, 'boss', { status: 'DRAFT' })).status).toBe(200);
  });

  it('validates input', async () => {
    for (const bad of [{}, { title: 't', cost: -1 }, { title: 't', website: ' JavaScript:alert(1)' }, { title: 't', location: { lat: 900 } },
      { title: 't', startTime: '2026-05-02', endTime: '2026-05-01' }]) {
      expect((await call('post', '/events', 'olga', bad)).status).toBe(400);
    }
    expect((await call('get', '/events/abc/similar')).status).toBe(400);
    expect((await call('get', '/events/nearby?lat=999&lng=1')).status).toBe(400);
    expect((await call('put', `/events/${(await newEvent()).id}`, 'olga', {})).status).toBe(400);
  });

  it('never lists drafts publicly', async () => {
    const draft = await newEvent({ status: 'DRAFT' });
    for (const url of ['/events/nearby', '/events/recommendations', `/organizer/events?userId=${olga.id}`]) {
      expect((await call('get', url)).body.data).toEqual([]);
    }
    expect((await call('get', `/organizer/events?userId=${olga.id}`, 'olga')).body.data[0].id).toBe(draft.id);
  });

  it('filters by distance and tag', async () => {
    const near = await newEvent({ lat: 35.7, lng: 51.4, tags: ['#گیم'] });
    const far = await newEvent({ lat: 29.6, lng: 52.5, tags: ['گیم'] });
    await newEvent({ lat: 35.7, lng: 51.4, tags: ['#هنر'] });
    const ids = async (url: string) => (await call('get', url)).body.data.map((e: { id: number }) => e.id);
    expect(await ids(`/events/nearby?tag=${encodeURIComponent('گیم')}`)).toEqual([near.id, far.id]);
    expect(await ids(`/events/nearby?lat=35.7&lng=51.4&radius=20&tag=${encodeURIComponent('#گیم')}`)).toEqual([near.id]);
    const [first] = (await call('get', '/events/nearby?lat=35.7&lng=51.4')).body.data;
    expect(first).toMatchObject({ capacity: 100, distance: 0, location: { lat: 35.7 } });
  });

  it('imports the valid rows of a batch', async () => {
    const res = await call('post', '/events/batch', 'olga', { events: [{ title: 'a' }, { title: '' }, { title: 'b', cost: 5 }] });
    expect(res.body.data).toEqual({ total: 3, success: 2, failed: 1 });
  });

  it('shows one event by link, but not a draft', async () => {
    const event = await newEvent();
    const draft = await newEvent({ status: 'DRAFT' });
    expect((await call('get', `/events/${event.id}`)).body.data).toMatchObject({ id: event.id, organizer: { id: olga.id } });
    expect((await call('get', `/events/${draft.id}`, 'alice')).status).toBe(404);
    expect((await call('get', `/events/${draft.id}`, 'olga')).status).toBe(200);
  });

  it('finds similar events and nearby places', async () => {
    const event = await newEvent({ lat: 35.7, lng: 51.4, tags: ['x'] });
    const similar = await newEvent({ tags: ['x'] });
    await db.insert(places).values([{ name: 'near', lat: 35.701, lng: 51.401 }, { name: 'far', lat: 36.5, lng: 51.4 }]);
    expect((await call('get', `/events/${event.id}/similar`)).body.data.map((e: { id: number }) => e.id)).toEqual([similar.id]);
    expect((await call('get', `/events/${event.id}/nearby-places`)).body.data.map((p: { name: string }) => p.name)).toEqual(['near']);
  });
});

describe('tickets', () => {
  it('uses the price and buyer from the server', async () => {
    const event = await newEvent({ cost: 100_000 });
    const res = await call('post', '/tickets/buy', 'alice', { eventId: event.id, plusOne: true, amount: 1, userId: olga.id });
    expect(res.status).toBe(201);
    const rows = await db.select().from(tickets);
    expect(rows.map((t) => [t.userId, t.amount])).toEqual([[alice.id, 100_000], [alice.id, 90_000]]);
    expect((await call('get', `/users/${alice.id}/rsvped`, 'alice')).body.data).toHaveLength(1);
    expect((await call('get', `/users/${alice.id}/profile`, 'alice')).body.data.points).toBe(70);

    // Buying again must not cancel the RSVP or award the points twice.
    await call('post', '/tickets/buy', 'alice', { eventId: event.id, plusOne: true });
    expect((await call('get', `/users/${alice.id}/rsvped`, 'alice')).body.data).toHaveLength(1);
    expect((await call('get', `/users/${alice.id}/profile`, 'alice')).body.data.points).toBe(70);
  });

  it('never oversells under concurrent purchases', async () => {
    const event = await newEvent({ cost: 10, capacity: 5 });
    const results = await Promise.all(Array.from({ length: 15 }, () => call('post', '/tickets/buy', 'alice', { eventId: event.id })));
    expect(results.filter((r) => r.status === 201)).toHaveLength(5);
    expect(results.filter((r) => r.status === 409)).toHaveLength(10);
    expect(await db.select().from(tickets)).toHaveLength(5);
  });

  it('refuses drafts, past events and events sold elsewhere', async () => {
    for (const over of [{ status: 'DRAFT' }, { startTime: new Date(Date.now() - DAY) }, { ticketUrl: 'https://example.com' }]) {
      const event = await newEvent({ cost: 10, ...over });
      expect((await call('post', '/tickets/buy', 'alice', { eventId: event.id })).status).toBe(409);
    }
    expect((await call('post', '/tickets/buy', 'alice', { eventId: 12345 })).status).toBe(404);
  });

  it('lists attendees for the organizer only', async () => {
    const event = await newEvent({ cost: 10 });
    await call('post', '/tickets/buy', 'alice', { eventId: event.id });
    await call('post', '/interactions', 'boss', { eventId: event.id, type: 'RSVP' });
    const { data } = (await call('get', `/organizer/events/${event.id}/attendees`, 'olga')).body;
    expect(data.map((a: { name: string; amount: number }) => [a.name, a.amount])).toEqual([['alice', 10], ['boss', 0]]);
    expect((await call('get', `/organizer/events/${event.id}/attendees`, 'alice')).status).toBe(403);
  });

  it('protects events that have paid tickets from deletion', async () => {
    const event = await newEvent({ cost: 10 });
    await call('post', '/tickets/buy', 'alice', { eventId: event.id });
    expect((await call('delete', `/events/${event.id}`, 'olga')).status).toBe(409);
    expect((await call('get', `/organizer/events/${event.id}/stats`, 'olga')).body.data).toMatchObject({ ticketsSold: 1, revenue: 10, rsvps: 1 });
    expect((await call('get', `/organizer/events/${event.id}/stats`, 'alice')).status).toBe(403);
    expect((await call('delete', `/events/${event.id}`, 'boss')).status).toBe(200);
    expect(await db.select().from(tickets)).toHaveLength(0);
  });
});

describe('interactions', () => {
  const points = async () => (await call('get', `/users/${alice.id}/profile`, 'alice')).body.data.points;

  it('stores RSVPs and views, and toggles', async () => {
    const event = await newEvent();
    expect((await call('post', '/interactions', 'alice', { eventId: event.id, type: 'RSVP', userId: olga.id })).body.action).toBe('rsvp');
    await call('post', '/interactions', 'alice', { eventId: event.id, type: 'VIEW' });
    const rows = await db.select().from(interactions);
    expect(rows.map((r) => [r.userId, r.type])).toEqual([[alice.id, 'RSVP'], [alice.id, 'VIEW']]);
    expect((await call('post', '/interactions', 'alice', { eventId: event.id, type: 'RSVP' })).body.action).toBe('unrsvped');
    expect((await call('get', `/users/${alice.id}/rsvped`, 'alice')).body.data).toEqual([]);
  });

  it('awards points once per event, so toggling cannot farm them', async () => {
    const event = await newEvent();
    for (let i = 0; i < 5; i++) await call('post', '/interactions', 'alice', { eventId: event.id, type: 'SAVE' });
    expect(await points()).toBe(10);
    expect((await call('post', `/users/${alice.uid}/points`, 'alice', { points: 9999 })).status).toBe(404);
  });

  it('keeps one row when the same toggle arrives twice at once', async () => {
    const event = await newEvent();
    await Promise.all([1, 2, 3].map(() => call('post', '/interactions', 'alice', { eventId: event.id, type: 'SAVE' })));
    expect(await db.select().from(interactions)).toHaveLength(1);
  });

  it('enforces capacity on free events', async () => {
    const event = await newEvent({ capacity: 1 });
    expect((await call('post', '/interactions', 'alice', { eventId: event.id, type: 'RSVP' })).status).toBe(201);
    expect((await call('post', '/interactions', 'olga', { eventId: event.id, type: 'RSVP' })).status).toBe(409);
  });

  it('clears the history but keeps registrations', async () => {
    const event = await newEvent();
    for (const type of ['SAVE', 'VIEW', 'RSVP']) await call('post', '/interactions', 'alice', { eventId: event.id, type });
    await call('delete', '/users/me/interactions', 'alice');
    expect((await db.select().from(interactions)).map((r) => r.type)).toEqual(['RSVP']);
  });
});

describe('catalog', () => {
  it('stores places with city, gallery and hours', async () => {
    const body = { name: 'کافه', city: 'شیراز', galleryUrls: ['/uploads/a.png'], workingHours: '[]', amenities: ['وای‌فای'] };
    expect((await call('post', '/places', 'alice', body)).status).toBe(403);
    const created = await call('post', '/places', 'olga', body);
    expect(created.body).toMatchObject(body);
    expect((await call('put', `/places/${created.body.id}`, 'olga', { name: 'x' })).status).toBe(403);
    expect((await call('put', `/places/${created.body.id}`, 'boss', { name: 'x' })).body.name).toBe('x');
  });

  it("links only the owner's events to a chain", async () => {
    const mine = await newEvent();
    const foreign = await newEvent({ organizerId: boss.id });
    const chain = (await call('post', '/chains', 'olga', { name: 'جشنواره', eventIds: [mine.id, foreign.id] })).body;
    expect((await call('get', `/chains/${chain.id}`)).body.events.map((e: { id: number }) => e.id)).toEqual([mine.id]);
    expect((await call('put', `/chains/${chain.id}`, 'alice', { name: 'x' })).status).toBe(403);
    expect((await call('put', `/chains/${chain.id}`, 'olga', { eventIds: [] })).status).toBe(200);
    expect((await call('get', `/chains/${chain.id}`)).body.events).toEqual([]);
  });

  it('stores vibes, flows and hubs', async () => {
    const vibe = await call('post', '/vibes', 'olga', { title: 'غروب', polygon: [{ lat: 1, lng: 2 }, { lat: 3, lng: 4 }] });
    expect(vibe.body).toMatchObject({ centerLat: 2, centerLng: 3 });
    expect((await call('post', '/flows', 'olga', { title: 'گیمرها', tags: ['گیم'] })).status).toBe(201);
    expect((await call('get', '/flows')).body[0].tags).toEqual(['گیم']);
    expect((await call('post', '/hubs', 'alice', { name: 'هاب', type: 'عمومی', ownerId: boss.id })).body.data.ownerId).toBe(alice.id);
  });

  it('toggles following a hub', async () => {
    const { id } = (await call('post', '/hubs', 'alice', { name: 'هاب', type: 'عمومی' })).body.data;
    expect((await call('post', `/hubs/${id}/follow`, 'olga')).body.data).toEqual({ isFollowing: true, followersCount: 1 });
    expect((await call('get', '/hubs', 'olga')).body.data[0]).toMatchObject({ isFollowing: true, followersCount: 1 });
    expect((await call('get', '/hubs', 'alice')).body.data[0].isFollowing).toBe(false);
    expect((await call('post', `/hubs/${id}/follow`, 'olga')).body.data).toEqual({ isFollowing: false, followersCount: 0 });
  });

  it('serves settings publicly but only admins write them', async () => {
    expect((await call('put', '/admin/settings', 'boss', { key: 'secret', value: [] })).status).toBe(400);
    await call('put', '/admin/settings', 'boss', { key: 'event_categories', value: ['#x'] });
    expect((await call('get', '/settings')).body.data.event_categories).toEqual(['#x']);
  });
});

describe('uploads', () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);
  const send = (data: Buffer, name: string, token?: string) => {
    const req = request(app).post('/api/upload').attach('file', data, name);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };

  it('accepts real images only and picks the extension itself', async () => {
    expect((await send(png, 'a.png')).status).toBe(401);
    expect((await send(Buffer.from('<script>alert(1)</script>'), 'a.png', 'alice')).status).toBe(415);
    expect((await send(Buffer.alloc(9 * 1024 * 1024), 'a.png', 'alice')).status).toBe(413);
    const res = await send(png, 'evil.html', 'alice');
    expect(res.body.url).toMatch(/^\/uploads\/[\w-]+\.png$/);
    const served = await request(app).get(res.body.url);
    expect(served.headers['content-security-policy']).toContain('sandbox');
    fs.rmSync(path.join('public', res.body.url));
  });
});

describe('finder and trip planner', () => {
  it('needs an account and searches stored events and places', async () => {
    await newEvent({ title: 'کنسرت سنتور', city: 'شیراز', cost: 200_000 });
    await newEvent({ title: 'شب موسیقی', city: 'شيراز', cost: 0 });
    await newEvent({ title: 'کنسرت پاپ', city: 'تهران', cost: 0 });
    await db.insert(places).values({ name: 'کافه باغ', city: 'شیراز' });
    const ask = async (message: string) => (await call('post', '/finder', 'alice', { message })).body.data;
    const titles = (r: { events: { title: string }[] }) => r.events.map((e) => e.title);

    expect((await call('post', '/finder', undefined, { message: 'سلام' })).status).toBe(401);
    expect(titles(await ask('سلام'))).toHaveLength(3);
    expect(titles(await ask('کنسرت رایگان در شیراز؟'))).toEqual(['شب موسیقی']);
    expect((await ask('کافه در شیراز')).places.map((p: { name: string }) => p.name)).toEqual(['کافه باغ']);
    const none = await ask('والیبال');
    expect([none.events, none.places]).toEqual([[], []]);
    expect(none.reply).toContain('ثبت نشده');
  });

  it('plans trips with places of the requested city only', async () => {
    await db.insert(places).values([
      { name: 'ارم', city: 'شیراز' }, { name: 'لاله', city: 'تهران' }, { name: 'ساحل', city: 'كيش' },
    ]);
    const plan = async (city: string) => (await call('post', '/trip-planner', 'alice', { city })).body.data;
    expect((await plan('شیراز')).places.map((p: { name: string }) => p.name)).toEqual(['ارم']);
    expect((await plan('کیش')).places.map((p: { name: string }) => p.name)).toEqual(['ساحل']);
    expect((await plan('یزد')).places).toEqual([]);
  });

  it('refuses to crawl unknown hosts', async () => {
    for (const url of ['http://169.254.169.254/latest', 'http://localhost:3000', 'file:///etc/passwd', 'https://evil.com/?evand.com']) {
      expect((await call('post', '/crawler/run', 'boss', { url })).status).toBe(400);
    }
  });
});
