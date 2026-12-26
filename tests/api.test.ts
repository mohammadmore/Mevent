import { eq, sql } from 'drizzle-orm';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.ts';
import { deleteUnusedUploads } from '../server/lib/uploads.ts';
import { cache } from '../server/lib/cache.ts';
import { db, pool } from '../src/db/index.ts';
import { runMigrations } from '../src/db/migrate.ts';
import { events, hubs, interactions, places, tickets, users } from '../src/db/schema.ts';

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
  await db.execute(sql`TRUNCATE users, events, places, chains, flows, vibes, hubs, settings, interactions, tickets, point_awards, hub_follows, credentials, sessions, notifications, uploads, saved_trips, audit_log RESTART IDENTITY CASCADE`);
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

describe('accounts with a password', () => {
  const password = 'correct horse';
  const register = (method: string, identifier: string, over = {}) => call('post', '/auth/register', undefined, { method, identifier, name: 'سارا', password, ...over });
  const allow = (value: unknown) => call('put', '/admin/settings', 'boss', { key: 'signup_methods', value });

  it('signs up with an e-mail, a phone number or neither, and signs in again', async () => {
    const cases = [
      ['email', 'Sara@Example.com', { email: 'sara@example.com', phone: null }, 'sara@example.com'],
      ['phone', '۰۹۱۲ ۳۴۵ ۶۷۸۹', { email: null, phone: '+989123456789' }, '00989123456789'],
      ['username', 'Sara_1', { email: null, phone: null }, 'sara_1'],
    ] as const;
    for (const [method, identifier, contact, typed] of cases) {
      const res = await register(method, identifier);
      expect(res.status).toBe(201);
      expect(res.body.data.user).toMatchObject({ role: 'USER', name: 'سارا', ...contact });
      expect(JSON.stringify(res.body.data.user)).not.toMatch(/hash/i);
      expect((await call('get', '/auth/me', res.body.data.token)).body.data.signIn.method).toBe(method);
      expect((await register(method, identifier)).status).toBe(409);
      const login = await call('post', '/auth/login', undefined, { identifier: typed, password });
      expect(login.body.data.user.id).toBe(res.body.data.user.id);
    }
  });

  it('accepts only the methods that the admin allows, in every combination', async () => {
    const ids = { email: 'a@b.co', phone: '09120000000', username: 'someone' };
    const all = Object.keys(ids) as (keyof typeof ids)[];
    for (let mask = 1; mask < 8; mask++) {
      await db.execute(sql`TRUNCATE credentials`);
      const allowed = all.filter((_, i) => mask & (1 << i));
      expect((await allow(allowed)).status).toBe(200);
      expect((await call('get', '/settings')).body.data.signup_methods).toEqual(allowed);
      for (const m of all) expect((await register(m, ids[m])).status).toBe(allowed.includes(m) ? 201 : 403);
      expect((await call('post', '/auth/sync', `google${mask}`)).status).toBe(allowed.includes('email') ? 200 : 403);
    }
    // Accounts that exist can still sign in, and sign-up cannot be closed by accident.
    await allow(['phone']);
    expect((await call('post', '/auth/sync', 'alice')).status).toBe(200);
    for (const bad of [[], ['fax'], 'email', null]) expect((await allow(bad)).status).toBe(400);
    expect((await call('put', '/admin/settings', 'alice', { key: 'signup_methods', value: ['email'] })).status).toBe(403);
  });

  it('gives an unverified address no rights', async () => {
    const res = await register('email', 'boss@example.com', { role: 'ADMIN' });
    expect(res.body.data.user.role).toBe('USER');
    expect(res.body.data.user.id).not.toBe(boss.id);
    expect((await call('get', '/admin/users', res.body.data.token)).status).toBe(403);
    await register('username', 'friend', { ref: alice.id });
    await call('post', '/auth/sync', 'unverified', { ref: alice.id });
    expect((await call('get', `/users/${alice.id}/profile`, 'alice')).body.data.points).toBe(0);
  });

  it('explains what is wrong with the input', async () => {
    expect((await register('email', 'nope')).body.error).toContain('ایمیل');
    expect((await register('phone', '02112345678')).body.error).toContain('شماره');
    expect((await register('username', '1x')).body.error).toContain('نام کاربری');
    expect((await register('username', 'fine_name', { password: 'short' })).body.error).toContain('رمز');
  });

  it('locks an account after repeated wrong passwords', async () => {
    await register('username', 'target');
    const login = (pw: string) => call('post', '/auth/login', undefined, { identifier: 'target', password: pw });
    expect((await call('post', '/auth/login', undefined, { identifier: 'nobody', password })).body.error).toBe((await login('x')).body.error);
    for (let i = 0; i < 9; i++) expect((await login('wrong')).status).toBe(401);
    expect((await login(password)).status).toBe(429);
  });

  it('resets the password with the recovery code, once, and signs other devices out', async () => {
    const { token, recoveryCode } = (await register('username', 'forgetful')).body.data;
    const reset = (code: string) => call('post', '/auth/reset', undefined, { identifier: 'forgetful', recoveryCode: code, password: 'new password' });
    expect((await reset('AAAAA-AAAAA-AAAAA-AAAAA')).status).toBe(400);
    const done = await reset(recoveryCode.toLowerCase().replaceAll('-', ' '));
    expect(done.status).toBe(200);
    expect((await call('get', '/auth/me', token)).status).toBe(401);
    expect((await call('get', '/auth/me', done.body.data.token)).status).toBe(200);
    expect((await reset(recoveryCode)).status).toBe(400);
    expect((await call('post', '/auth/login', undefined, { identifier: 'forgetful', password })).status).toBe(401);
  });

  it('changes the password, and logs out', async () => {
    const { token } = (await register('username', 'changer')).body.data;
    expect((await call('put', '/auth/password', token, { currentPassword: 'no', password: 'another one' })).status).toBe(400);
    const next = (await call('put', '/auth/password', token, { currentPassword: password, password: 'another one' })).body.data.token;
    expect((await call('get', '/auth/me', token)).status).toBe(401);
    await call('post', '/auth/logout', next);
    expect((await call('get', '/auth/me', next)).status).toBe(401);
    expect((await call('put', '/auth/password', 'alice', { currentPassword: 'x', password: 'another one' })).status).toBe(400);
  });

  it('lets an admin find, block and help a user', async () => {
    const { token, user } = (await register('phone', '09121112233')).body.data;
    const found = (await call('get', '/admin/users?q=09121112233', 'boss')).body;
    expect(found).toMatchObject({ total: 1, data: [{ id: user.id, signIn: { method: 'phone' } }] });
    const code = (await call('post', `/admin/users/${user.id}/recovery-code`, 'boss')).body.data.recoveryCode;
    expect((await call('post', `/admin/users/${alice.id}/recovery-code`, 'boss')).status).toBe(409);
    await call('put', `/admin/users/${user.id}/block`, 'boss', { blocked: true });
    expect((await call('get', '/auth/me', token)).status).toBe(401);
    expect((await call('post', '/auth/login', undefined, { identifier: '09121112233', password })).status).toBe(403);
    await call('put', `/admin/users/${user.id}/block`, 'boss', { blocked: false });
    expect((await call('post', '/auth/reset', undefined, { identifier: '09121112233', recoveryCode: code, password })).status).toBe(200);
    await call('put', `/admin/users/${alice.id}/block`, 'boss', { blocked: true });
    expect((await call('get', '/hubs', 'alice')).status).toBe(403);
    expect((await call('post', '/auth/sync', 'alice')).status).toBe(403);
    expect((await call('put', `/admin/users/${boss.id}/block`, 'boss', { blocked: true })).status).toBe(400);
    const log = (await call('get', '/admin/audit', 'boss')).body.data;
    expect(log.map((r: { action: string }) => r.action)).toContain('user.recovery-code');
    expect(JSON.stringify(log)).not.toContain(code);
  });

  it('deletes an account and its personal data', async () => {
    const { token, user } = (await register('email', 'gone@example.com')).body.data;
    const event = await newEvent({ cost: 10 });
    await call('post', '/tickets/buy', token, { eventId: event.id });
    expect((await call('delete', '/users/me', token)).status).toBe(200);
    expect((await call('get', '/auth/me', token)).status).toBe(401);
    const [row] = await db.select().from(users).where(eq(users.id, user.id));
    expect(row).toMatchObject({ email: null, phone: null, points: 0 });
    expect((await db.select().from(tickets))[0].paymentStatus).toBe('REFUND_PENDING');
    expect((await register('email', 'gone@example.com')).status).toBe(201);
    expect((await call('delete', '/users/me', 'olga')).status).toBe(409);
    expect((await call('delete', '/users/me', 'boss')).status).toBe(409);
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

  it('searches all events and hides the ones that are over', async () => {
    await newEvent({ title: 'كنسرت پاییزی' });
    await newEvent({ title: 'x', tags: ['#کنسرت'] });
    await newEvent({ title: 'کنسرت قدیمی', startTime: new Date(Date.now() - DAY) });
    await newEvent({ title: 'کنسرت پیش‌نویس', status: 'DRAFT' });
    await newEvent({ title: 'چیز دیگر', startTime: new Date(Date.now() - DAY), endTime: new Date(Date.now() + DAY) });
    expect((await call('get', `/events/search?q=${encodeURIComponent('کنسرت')}`)).body.data).toHaveLength(2);
    expect((await call('get', '/events/search?q=')).status).toBe(400);
    expect((await call('get', '/events/nearby')).body.data).toHaveLength(3);
  });

  it('puts events that match the interests first, with or without #', async () => {
    await newEvent({ title: 'a', tags: ['هنر'] });
    await newEvent({ title: 'b', tags: ['ورزشی'] });
    await call('put', `/users/${alice.id}/preferences`, 'alice', { preferences: ['#ورزشی'] });
    expect((await call('get', '/events/recommendations', 'alice')).body.data[0].title).toBe('b');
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
    expect((await call('post', '/interactions', 'boss', { eventId: event.id, type: 'RSVP' })).status).toBe(409);
    await call('post', '/tickets/buy', 'boss', { eventId: event.id });
    const { data } = (await call('get', `/organizer/events/${event.id}/attendees`, 'olga')).body;
    expect(data.map((a: { name: string; amount: number }) => [a.name, a.amount])).toEqual([['alice', 10], ['boss', 10]]);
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

describe('cancelling, refunds and the door', () => {
  const inbox = async (token: string) => (await call('get', '/notifications', token)).body.data;
  const buy = async (event: { id: number }, token = 'alice') => (await call('post', '/tickets/buy', token, { eventId: event.id })).body.data;

  it('tells guests about a cancelled event and tracks the refund', async () => {
    const event = await newEvent({ cost: 10 });
    const ticket = await buy(event);
    await call('put', `/events/${event.id}`, 'olga', { status: 'CANCELLED' });
    const { items, unread } = await inbox('alice');
    expect(unread).toBe(1);
    expect(items[0].body).toContain('بازپرداخت');
    expect((await call('get', `/events/${event.id}`)).body.data.status).toBe('CANCELLED');
    expect((await call('get', '/events/nearby')).body.data).toEqual([]);
    expect((await call('get', `/organizer/events/${event.id}/attendees`, 'olga')).body).toMatchObject({ data: [], refunds: [{ ticketId: ticket.id }] });
    expect((await call('post', `/organizer/tickets/${ticket.id}/refunded`, 'alice')).status).toBe(403);
    expect((await call('post', `/organizer/tickets/${ticket.id}/refunded`, 'olga')).status).toBe(200);
    expect((await call('post', `/organizer/tickets/${ticket.id}/refunded`, 'olga')).status).toBe(409);
    expect((await call('put', `/events/${event.id}`, 'olga', { status: 'PUBLISHED' })).status).toBe(409);
    expect((await inbox('alice')).unread).toBe(2);
    await call('post', '/notifications/read', 'alice', { ids: [items[0].id] });
    expect((await inbox('alice')).unread).toBe(1);
  });

  it('reports a new time or place, but not other edits', async () => {
    const event = await newEvent();
    await call('post', '/interactions', 'alice', { eventId: event.id, type: 'RSVP' });
    await call('put', `/events/${event.id}`, 'olga', { title: 'نام تازه' });
    expect((await inbox('alice')).unread).toBe(0);
    await call('put', `/events/${event.id}`, 'olga', { startTime: new Date(Date.now() + 5 * DAY), location: { address: 'سالن دو' } });
    expect((await inbox('alice')).items[0].body).toContain('زمان و مکان');
  });

  it('returns a ticket and frees its seat, within the deadline of the event', async () => {
    const event = await newEvent({ cost: 10, capacity: 1 });
    const ticket = await buy(event);
    expect((await call('post', '/interactions', 'alice', { eventId: event.id, type: 'RSVP' })).status).toBe(409);
    expect((await call('post', `/tickets/${ticket.id}/cancel`, 'olga')).status).toBe(404);
    expect((await call('post', `/tickets/${ticket.id}/cancel`, 'alice')).body.data.status).toBe('REFUND_PENDING');
    expect((await call('post', `/tickets/${ticket.id}/cancel`, 'alice')).status).toBe(404);
    expect((await call('get', `/users/${alice.id}/rsvped`, 'alice')).body.data).toEqual([]);
    expect((await buy(event, 'boss')).id).toBeTruthy();

    const policy = (option: string) => ({ advancedDetails: { cancellationPolicy: { hasFeature: true, option } } });
    for (const option of ['غیرقابل لغو', 'لغو تا ۴۸ ساعت قبل']) {
      const strict = await buy(await newEvent({ cost: 10, ...policy(option) }));
      expect((await call('post', `/tickets/${strict.id}/cancel`, 'alice')).status).toBe(409);
    }
  });

  it('admits each ticket once, even when two doors scan it together', async () => {
    const event = await newEvent({ cost: 10 });
    const { paymentId, id } = await buy(event);
    const scan = (code: string, token = 'olga') => call('post', `/organizer/events/${event.id}/check-in`, token, { code });
    expect((await scan(paymentId, 'alice')).status).toBe(403);
    const results = await Promise.all([scan(paymentId), scan(paymentId.toLowerCase())]);
    expect(results.map((r) => r.body.data.alreadyUsed).sort()).toEqual([false, true]);
    expect((await scan('NOPE')).status).toBe(404);
    expect((await call('post', `/tickets/${id}/cancel`, 'alice')).status).toBe(409);
  });

  it('protects people who already registered', async () => {
    const event = await newEvent({ capacity: 5 });
    for (const t of ['alice', 'boss']) await call('post', '/interactions', t, { eventId: event.id, type: 'RSVP' });
    expect((await call('put', `/events/${event.id}`, 'olga', { capacity: 1 })).status).toBe(409);
    expect((await call('put', `/events/${event.id}`, 'olga', { capacity: 2 })).status).toBe(200);
    expect((await call('put', `/events/${event.id}`, 'olga', { cost: 100 })).status).toBe(409);
    await call('put', `/events/${event.id}`, 'olga', { status: 'DRAFT' });
    expect((await call('get', `/events/${event.id}`, 'alice')).status).toBe(200);
    await call('delete', `/events/${event.id}`, 'olga');
  });
});

describe('co-organizers', () => {
  it('may edit and see guests, but not cancel, delete or pick the team', async () => {
    await signIn('coco');
    const coco = (await call('post', '/users/me/organizer', 'coco')).body.data;
    const event = await newEvent();
    expect((await call('put', `/events/${event.id}`, 'olga', { coOrganizerIds: [alice.id] })).status).toBe(400);
    expect((await call('put', `/events/${event.id}`, 'olga', { coOrganizerIds: [coco.id] })).status).toBe(200);
    expect((await call('get', '/notifications', 'coco')).body.data.unread).toBe(1);
    expect((await call('put', `/events/${event.id}`, 'coco', { title: 'ویرایش همکار', status: 'CANCELLED', coOrganizerIds: [] })).status).toBe(200);
    expect((await call('get', `/events/${event.id}`)).body.data).toMatchObject({ title: 'ویرایش همکار', status: 'PUBLISHED', coOrganizerIds: [coco.id] });
    expect((await call('get', `/organizer/events/${event.id}/stats`, 'coco')).status).toBe(200);
    expect((await call('get', `/organizer/events?userId=${coco.id}`, 'coco')).body.data).toHaveLength(1);
    expect((await call('delete', `/events/${event.id}`, 'coco')).status).toBe(403);
    expect((await call('delete', `/events/${event.id}/co-organizers/me`, 'coco')).status).toBe(200);
    expect((await call('get', `/organizer/events/${event.id}/stats`, 'coco')).status).toBe(403);
  });

  it('refuses communities and places that do not exist', async () => {
    for (const over of [{ hubIds: [99] }, { hubId: 99 }, { placeId: 99 }]) {
      expect((await call('post', '/events', 'olga', { title: 't', ...over })).status).toBe(400);
    }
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

  it('accepts registrations only for free, open events', async () => {
    const rsvp = async (over: object) => (await call('post', '/interactions', 'alice', { eventId: (await newEvent(over)).id, type: 'RSVP' })).status;
    expect(await rsvp({ cost: 10 })).toBe(409);
    expect(await rsvp({ startTime: new Date(Date.now() - DAY) })).toBe(409);
    expect(await rsvp({ status: 'CANCELLED' })).toBe(409);
    const draft = await newEvent({ status: 'DRAFT' });
    for (const type of ['RSVP', 'SAVE', 'VIEW', 'SHARE']) {
      expect((await call('post', '/interactions', 'alice', { eventId: draft.id, type })).status).toBe(404);
    }
    for (const page of ['similar', 'nearby-places']) expect((await call('get', `/events/${draft.id}/${page}`)).status).toBe(404);
    expect((await call('post', '/tickets/buy', 'alice', { eventId: (await newEvent()).id })).status).toBe(409);
  });

  it('counts a view once per person and takes points back when a registration is undone', async () => {
    const event = await newEvent();
    for (let i = 0; i < 3; i++) await call('post', '/interactions', 'alice', { eventId: event.id, type: 'VIEW' });
    expect(await db.select().from(interactions)).toHaveLength(1);
    for (const total of [51, 1, 51]) {
      await call('post', '/interactions', 'alice', { eventId: event.id, type: 'RSVP' });
      expect(await points()).toBe(total);
    }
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
    const created = await call('post', '/places', 'boss', body);
    expect(created.body).toMatchObject(body);
    expect((await call('put', `/places/${created.body.id}`, 'olga', { name: 'x' })).status).toBe(403);
    expect((await call('put', `/places/${created.body.id}`, 'boss', { name: 'x' })).body.name).toBe('x');
  });

  it('holds entries of organizers for approval, unless that is turned off', async () => {
    const vibe = (await call('post', '/vibes', 'olga', { title: 'غروب', status: 'PUBLISHED' })).body;
    expect(vibe.status).toBe('DRAFT');
    expect((await call('get', '/vibes')).body).toEqual([]);
    await call('put', `/vibes/${vibe.id}`, 'boss', { status: 'PUBLISHED' });
    expect((await call('get', '/vibes')).body).toHaveLength(1);
    expect((await call('get', '/notifications', 'olga')).body.data.unread).toBe(1);
    await call('put', '/admin/settings', 'boss', { key: 'require_approval', value: false });
    expect((await call('post', '/flows', 'olga', { title: 'x', tags: ['x'] })).body.status).toBe('PUBLISHED');
  });

  it('deletes entries without breaking the events that use them', async () => {
    const [place] = await db.insert(places).values({ name: 'کافه' }).returning();
    const hub = (await call('post', '/hubs', 'olga', { name: 'هاب' })).body.data;
    const keep = (await call('post', '/hubs', 'olga', { name: 'هاب ۲' })).body.data;
    const event = (await call('post', '/events', 'olga', { title: 't', placeId: place.id, hubIds: [hub.id, keep.id] })).body.data;
    expect(event.hubId).toBe(hub.id);
    expect((await call('get', `/hubs/${keep.id}/events`)).body.data).toHaveLength(1);
    const chain = (await call('post', '/chains', 'olga', { name: 'ج', eventIds: [event.id] })).body;
    expect((await call('delete', `/places/${place.id}`, 'olga')).status).toBe(403);
    expect((await call('delete', `/hubs/${hub.id}`, 'alice')).status).toBe(403);
    expect((await call('put', `/hubs/${hub.id}`, 'olga', { name: 'نو' })).body.data.name).toBe('نو');
    expect((await call('delete', `/places/${place.id}`, 'boss')).status).toBe(200);
    expect((await call('delete', `/hubs/${hub.id}`, 'olga')).status).toBe(200);
    expect((await call('delete', `/chains/${chain.id}`, 'olga')).status).toBe(200);
    expect(await db.select().from(hubs)).toHaveLength(1);
    expect((await call('get', `/events/${event.id}`)).body.data).toMatchObject({ placeId: null, chainId: null, hubId: null, hubIds: [keep.id] });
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
    expect((await call('post', '/flows', 'boss', { title: 'گیمرها', tags: ['گیم'] })).status).toBe(201);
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
  const send = (data: Buffer, name: string, token?: string) => {
    const req = request(app).post('/api/upload').attach('file', data, name);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };

  it('accepts real images only, and stores them in the database without metadata', async () => {
    const png = await sharp({ create: { width: 40, height: 20, channels: 3, background: 'red' } })
      .withExif({ IFD0: { Copyright: 'secret-place' } }).png().toBuffer();
    const fake = Buffer.concat([png.subarray(0, 30), Buffer.alloc(16)]);
    expect((await send(fake, 'a.png', 'alice')).status).toBe(415);
    expect((await send(png, 'a.png')).status).toBe(401);
    expect((await send(Buffer.from('<script>alert(1)</script>'), 'a.png', 'alice')).status).toBe(415);
    expect((await send(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'), 'a.png', 'alice')).status).toBe(415);
    expect((await send(Buffer.alloc(9 * 1024 * 1024), 'a.png', 'alice')).status).toBe(413);
    const res = await send(png, 'evil.html', 'alice');
    expect(res.body.url).toMatch(/^\/uploads\/[\w-]+\.webp$/);
    const served = await request(app).get(res.body.url);
    expect(served.headers['content-security-policy']).toContain('sandbox');
    expect(served.headers['content-type']).toBe('image/webp');
    expect(served.body.includes('secret-place')).toBe(false);
    expect((await request(app).get('/uploads/nothing.webp')).status).toBe(404);

    // An image in use is kept; a forgotten one goes after a day.
    const other = (await send(png, 'b.png', 'alice')).body.url;
    await newEvent({ imageUrl: res.body.url });
    await db.execute(sql`UPDATE uploads SET created_at = now() - interval '2 days'`);
    expect(await deleteUnusedUploads()).toBe(1);
    expect((await request(app).get(other)).status).toBe(404);
    expect((await request(app).get(res.body.url)).status).toBe(200);
  });
});

describe('saved trips', () => {
  it('belong to their owner', async () => {
    const trip = (await call('post', '/trips', 'alice', { data: { title: 'شیراز' } })).body.data;
    await call('delete', `/trips/${trip.id}`, 'olga');
    expect((await call('get', '/trips', 'olga')).body.data).toEqual([]);
    expect((await call('get', '/trips', 'alice')).body.data[0].data.title).toBe('شیراز');
    await call('delete', `/trips/${trip.id}`, 'alice');
    expect((await call('get', '/trips', 'alice')).body.data).toEqual([]);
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
