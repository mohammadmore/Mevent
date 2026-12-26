import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { companionMessages, companionPosts, companionRequests, events, hubs, places, tickets, trips, uploads, users } from '../src/db/schema.ts';
import { extractIcs, findDate, isJalaliDate } from '../src/server/eventExtractor.ts';
import { crawledEventToRow } from '../src/server/helpers.ts';
import { injectPageMeta, sitemapXml } from '../src/server/seo.ts';
import { pagePolicy } from '../src/server/csp.ts';
import { pruneUploads } from '../src/server/uploads.ts';
import { cleanHandle, cleanUrl } from '../src/lib/links.ts';
import { isEventOver, parseTehran, toTehranInput } from '../src/lib/time.ts';
import { Client, DAY, PASSWORD, db, emptyDatabase, eventually, file, member, newEvent, points, smsSignIn, startApp, stopApp } from './helpers.ts';

let olga: Client, sara: Client, boss: Client;

beforeAll(startApp);
afterAll(stopApp);
beforeEach(async () => {
  await emptyDatabase();
  [olga, sara, boss] = await Promise.all([member('olga', 'ORGANIZER', { kycStatus: 'VERIFIED' }), member('sara'), member('boss', 'ADMIN')]);
});

const act = (client: Client, eventId: number, type: string) => client.post('/interactions', { eventId, type });
const eventRow = async (id: number) => (await db.select().from(events).where(eq(events.id, id)))[0];
const inbox = async (client: Client) => (await client.get('/notifications')).body.data as { title: string; type: string }[];
const soon = (days = 3) => new Date(Date.now() + days * DAY).toISOString();

describe('Tehran time', () => {
  it('reads a time without a zone as Tehran time, and shows it the same way', async () => {
    expect(parseTehran('2027-05-01T18:00')?.toISOString()).toBe('2027-05-01T14:30:00.000Z');
    expect(toTehranInput('2027-05-01T14:30:00.000Z')).toBe('2027-05-01T18:00');
    expect([parseTehran('2027-02-30'), parseTehran('x'), parseTehran(5)]).toEqual([null, null, null]);
    expect([isEventOver({ startTime: soon(-1) }), isEventOver({ startTime: soon(-1), endTime: soon(1) }), isEventOver({})]).toEqual([true, false, false]);
    const { body } = await olga.post('/events', { title: 'شب شعر', startTime: '2027-05-01T18:00', endTime: '2027-05-01T21:00' });
    expect(body.data.startTime).toBe('2027-05-01T14:30:00.000Z');
  });
});

describe('what an event may contain', () => {
  it('refuses wrong values with a message instead of a server error', async () => {
    const good = { title: 'رویداد', startTime: soon() };
    const wrong: object[] = [
      { title: { a: 1 } }, { title: '' }, { title: 'x'.repeat(201) }, { startTime: 'فردا' }, { startTime: soon(-2) }, { endTime: soon(1) },
      { cost: -5 }, { cost: 3e9 }, { cost: 500 }, { cost: 20, currency: 'USD' }, { currency: 'BTC' }, { capacity: 0 }, { capacity: 'زیاد' },
      { placeId: 999 }, { placeId: 9e12 }, { ticketUrl: 'javascript:alert(1)' }, { website: 'not a url' }, { imageUrl: 'data:text/html,x' },
      { advancedDetails: 'x' }, { location: { lat: 500, lng: 20 } }, { title: 'a\u0000b' },
    ];
    for (const over of wrong) {
      const res = await olga.post('/events', { ...good, ...over });
      expect(res.status, JSON.stringify(over)).toBe(400);
      expect(res.body.error).toMatch(/[\u0600-\u06FF]/);
    }
    const ok = await olga.post('/events', { ...good, capacity: '۲۵', cost: '۵۰٬۰۰۰', instagram: 'https://instagram.com/mevent/?hl=fa', website: 'example.ir' });
    expect(ok.body.data).toMatchObject({ capacity: 25, cost: 50_000, instagram: 'mevent', website: 'https://example.ir/' });
    expect((await olga.post('/events', { ...good, cost: 20, currency: 'USD', ticketUrl: 'https://tickets.example.com/1' })).status).toBe(201);
  });

  it('cleans addresses and handles', () => {
    expect([cleanUrl('example.ir/a'), cleanUrl(' JavaScript:alert(1)'), cleanUrl('data:x'), cleanUrl('http://localhost')]).toEqual(['https://example.ir/a', null, null, null]);
    expect([cleanHandle('telegram', 'https://t.me/s/mevent'), cleanHandle('twitter', '@me'), cleanHandle('instagram', 'a b')]).toEqual(['mevent', 'me', null]);
  });
});

describe('events people signed up for', () => {
  it('cannot be unpublished or shrunk below its guests, and tells them about a new place', async () => {
    const event = await newEvent(olga.id, { capacity: 3, address: 'خیابان الف', city: 'تهران' });
    const reza = await member('reza');
    await Promise.all([act(sara, event.id, 'RSVP'), act(reza, event.id, 'RSVP')]);
    expect((await olga.put(`/events/${event.id}`, { status: 'DRAFT' })).body.code).toBe('HAS_ATTENDEES');
    expect((await olga.put(`/events/${event.id}`, { capacity: 1 })).body.code).toBe('CAPACITY_TOO_LOW');
    expect((await olga.put(`/events/${event.id}`, { startTime: soon(9) })).body.code).toBe('USE_POSTPONE');
    // The form sends the same time back; that is not a change.
    expect((await olga.put(`/events/${event.id}`, { startTime: event.startTime!.toISOString(), capacity: 2, location: { address: 'خیابان ب' } })).status).toBe(200);
    expect((await eventually(() => inbox(sara), l => l.length > 0))[0].title).toContain('مکان');
    expect((await olga.del(`/events/${event.id}`)).status).toBe(200);
    expect((await eventually(() => inbox(reza), l => l.length > 1))[0].title).toContain('برگزار نمی‌شود');
  });

  it('cannot be joined once over', async () => {
    const event = await newEvent(olga.id, { startTime: new Date(Date.now() - 3600_000) });
    expect((await act(sara, event.id, 'RSVP')).body.code).toBe('EVENT_OVER');
    expect((await olga.put(`/events/${event.id}`, { title: 'نام تازه' })).status).toBe(200);
    expect((await olga.post(`/organizer/events/${event.id}/postpone`, { startTime: soon() })).status).toBe(400);
  });

  it('counts sign-ups and tickets together when a price was added or removed', async () => {
    const event = await newEvent(olga.id, { capacity: 2, cost: 0 });
    await act(sara, event.id, 'RSVP');
    await db.insert(tickets).values({ userId: boss.id, eventId: event.id, amount: 0, status: 'ACTIVE' });
    expect((await sara.get(`/events/${event.id}`)).body.data.seatsLeft).toBe(0);
    expect((await act(await member('reza'), event.id, 'RSVP')).body.code).toBe('FULL');
  });
});

describe('points', () => {
  it('are earned once per event, not for one\'s own, and not for hidden events', async () => {
    const event = await newEvent(olga.id);
    await act(sara, event.id, 'RSVP');
    expect(await points(sara.id)).toBe(50);
    await act(sara, event.id, 'RSVP');
    expect(await points(sara.id)).toBe(0);
    await Promise.all([act(sara, event.id, 'VIEW'), act(sara, event.id, 'VIEW'), act(sara, event.id, 'VIEW')]);
    expect(await points(sara.id)).toBe(1);
    await sara.del('/users/me/history');
    await act(sara, event.id, 'VIEW');
    expect(await points(sara.id)).toBe(1);
    await act(olga, event.id, 'SHARE');
    expect(await points(olga.id)).toBe(0);
    const draft = await newEvent(olga.id, { status: 'DRAFT' });
    expect((await act(sara, draft.id, 'SAVE')).status).toBe(404);
  });

  it('have a daily limit', async () => {
    for (let i = 0; i < 8; i++) await act(sara, (await newEvent(olga.id)).id, 'SHARE');
    expect(await points(sara.id)).toBe(300);
  });
});

describe('changing the phone number', () => {
  const code = async (client: Client, body: object) => (await client.post('/auth/otp/request', body)).body.devCode as string;

  it('needs a code from the current number', async () => {
    const { client } = await smsSignIn('09121234567');
    const other = (await smsSignIn('09121111111')).client;
    const next = await code(client, { phone: '09120000001', purpose: 'LINK' });
    expect((await client.post('/auth/phone/link', { phone: '09120000001', code: next })).body.code).toBe('OLD_CODE_REQUIRED');
    expect((await other.post('/auth/otp/request', { purpose: 'CHANGE', phone: '09121234567' })).body.phone ?? '').not.toContain('4567');
    await db.execute('DELETE FROM otp_codes WHERE phone = \'+989121234567\''); // no waiting between codes
    const oldCode = await code(client, { purpose: 'CHANGE' });
    expect((await client.post('/auth/phone/link', { phone: '09120000001', code: next, oldCode })).status).toBe(200);
    // The old number is free again and makes a new account.
    await db.execute('DELETE FROM otp_codes');
    expect((await smsSignIn('09121234567')).client.id).not.toBe(client.id);
  });

  it('needs the password on accounts that have one', async () => {
    await db.update(users).set({ phone: '+989121234567' }).where(eq(users.id, sara.id));
    const next = await code(sara, { phone: '09120000001', purpose: 'LINK' });
    expect((await sara.post('/auth/phone/link', { phone: '09120000001', code: next })).body.code).toBe('PASSWORD_REQUIRED');
    expect((await sara.post('/auth/phone/link', { phone: '09120000001', code: next, password: PASSWORD })).status).toBe(200);
  });
});

describe('reports', () => {
  const report = async (id: number, reporters: Client[]) => { for (const r of reporters) await r.post('/reports', { targetType: 'EVENT', targetId: id, reason: 'نامناسب' }); };

  it('take nothing down when they come from new accounts, or when people hold tickets', async () => {
    const event = await newEvent(olga.id);
    const people = await Promise.all(['r_1', 'r_2', 'r_3', 'r_4', 'r_5'].map(n => member(n.replace('_', 'eporter'))));
    await report(event.id, people);
    expect((await eventRow(event.id)).status).toBe('PUBLISHED');
    await db.update(users).set({ createdAt: new Date(Date.now() - 40 * DAY) });
    const joined = await newEvent(olga.id);
    await act(sara, joined.id, 'RSVP');
    await report(joined.id, people);
    expect((await eventRow(joined.id)).status).toBe('PUBLISHED');
    const quiet = await newEvent(olga.id);
    await report(quiet.id, people);
    expect((await eventRow(quiet.id)).status).toBe('HIDDEN');
    expect((await eventually(() => inbox(olga), l => l.some(n => n.type === 'MODERATION'))).some(n => n.type === 'MODERATION')).toBe(true);
  });

  it('leave drafts alone and bring a cancelled event back as cancelled', async () => {
    const cancelled = await newEvent(olga.id, { status: 'CANCELLED', cancelledAt: new Date() });
    await sara.post('/reports', { targetType: 'EVENT', targetId: cancelled.id, reason: 'نامناسب' });
    const [r] = (await boss.get('/admin/reports')).body.data;
    await boss.post(`/admin/reports/${r.id}`, { action: 'hide' });
    expect((await eventRow(cancelled.id)).status).toBe('HIDDEN');
    await boss.post(`/admin/reports/${r.id}`, { action: 'restore' });
    expect((await eventRow(cancelled.id)).status).toBe('CANCELLED');
  });
});

describe('groups', () => {
  it('are reviewed when public and stay unlisted when private', async () => {
    const pub = await sara.post('/hubs', { name: 'کوهنوردان', type: 'عمومی' });
    expect(pub.body.data.status).toBe('PENDING');
    const priv = (await sara.post('/hubs', { name: 'خانواده', type: 'خصوصی' })).body.data;
    expect((await olga.get('/hubs')).body.data).toEqual([]);
    expect((await sara.get('/hubs')).body.data).toHaveLength(2);
    await boss.post(`/admin/moderation/HUB/${pub.body.data.id}`, { action: 'approve' });
    const listed = (await olga.get('/hubs')).body.data;
    expect(listed.map((h: any) => h.name)).toEqual(['کوهنوردان']);
    expect(listed[0].joinKey).toBeUndefined();
    expect((await olga.post(`/hubs/${priv.id}/join`)).status).toBe(404);
    expect((await olga.get(`/hubs/${priv.id}/events`)).status).toBe(404);
    expect((await olga.post(`/hubs/${priv.id}/join`, { key: priv.joinKey })).body.isMember).toBe(true);
    expect((await olga.put(`/hubs/${priv.id}`, { name: 'مال من' })).status).toBe(404);
    const event = await newEvent(olga.id, { hubIds: [priv.id, 77] });
    expect((await sara.del(`/hubs/${priv.id}`)).status).toBe(200);
    expect((await eventRow(event.id)).hubIds).toEqual([77]);
    expect(await db.select().from(hubs)).toHaveLength(1);
  });
});

describe('an organizer\'s own places, vibes and chains', () => {
  it('can be listed and edited, and are reviewed again', async () => {
    expect((await olga.post('/places', { name: 'کافه' })).status).toBeLessThan(300);
    const [place] = await db.select().from(places);
    await boss.post(`/admin/moderation/PLACE/${place.id}`, { action: 'approve' });
    expect((await sara.put(`/organizer/content/places/${place.id}`, { name: 'x' })).status).toBe(404);
    expect((await olga.put(`/organizer/content/places/${place.id}`, { name: 'کافه نو', address: 'خیابان ج', imageUrl: 'https://example.com/a.jpg' })).body.status).toBe('PENDING');
    expect((await olga.get('/organizer/content')).body.data.places[0]).toMatchObject({ name: 'کافه نو', status: 'PENDING' });
    expect((await boss.get('/admin/moderation')).body.data[0]).toMatchObject({ type: 'PLACE', address: 'خیابان ج', images: ['https://example.com/a.jpg'], createdByName: 'olga' });
  });
});

describe('admin', () => {
  it('sends the empty events of a former organizer to drafts and hides a blocked one', async () => {
    const [empty, joined] = [await newEvent(olga.id, { title: 'خالی' }), await newEvent(olga.id, { title: 'پر' })];
    await act(sara, joined.id, 'RSVP');
    await boss.put(`/admin/users/${olga.id}/role`, { role: 'USER' });
    expect([(await eventRow(empty.id)).status, (await eventRow(joined.id)).status]).toEqual(['DRAFT', 'PUBLISHED']);
    await boss.put(`/admin/users/${olga.id}/block`, { blocked: true });
    const visitor = new Client();
    expect((await visitor.get(`/events/${joined.id}`)).status).toBe(404);
    expect((await visitor.get(`/users/${olga.id}/profile`)).status).toBe(404);
    expect((await sara.get(`/events/${joined.id}`)).status).toBe(200);
  });

  it('decides an organizer request once, finds events and refuses broken settings', async () => {
    await sara.post('/users/me/organizer-request', { note: 'می‌خواهم رویداد برگزار کنم.' });
    expect((await boss.post(`/admin/organizer-requests/${sara.id}`, { action: 'approve' })).status).toBe(200);
    expect((await boss.post(`/admin/organizer-requests/${sara.id}`, { action: 'reject' })).status).toBe(409);
    await newEvent(olga.id, { title: 'جشنواره انار', status: 'DRAFT' });
    await newEvent(olga.id);
    expect((await boss.get(`/admin/events?q=${encodeURIComponent('انار')}`)).body).toMatchObject({ total: 1, data: [{ title: 'جشنواره انار', organizerName: 'olga' }] });
    expect((await boss.get('/admin/events?status=PUBLISHED')).body.total).toBe(1);
    expect((await boss.put('/admin/settings', { key: 'event_categories', value: 'x' })).status).toBe(400);
  });

  it('is not flooded by browser error reports', async () => {
    for (let i = 0; i < 4; i++) await new Client().post('/client-errors', { message: 'boom' });
    await new Promise(r => setTimeout(r, 100));
    expect((await inbox(boss)).filter(n => n.type === 'SYSTEM')).toEqual([]);
  });
});

describe('imported events', () => {
  it('reads dates, ends and cities, and saves drafts', () => {
    const now = new Date('2026-05-01T00:00:00Z');
    expect(findDate('۵ دیدار مهم', now)).toBeNull();
    expect(findDate('۵ دی‌ماه ۱۴۰۵ ساعت ۱۸:۰۰', now)?.iso).toBe('2026-12-26T14:30:00.000Z');
    expect(findDate('31 مهر 1405', now)).toBeNull();
    expect([isJalaliDate(1403, 12, 30), isJalaliDate(1404, 12, 30), isJalaliDate(1404, 7, 31)]).toEqual([true, false, false]);
    const [item] = extractIcs('BEGIN:VCALENDAR\nBEGIN:VEVENT\nSUMMARY:نمایشگاه کتاب شیراز\nDTSTART;VALUE=DATE:20260510\nDTEND;VALUE=DATE:20260512\nEND:VEVENT');
    expect(item.endTime).toBe('2026-05-11T20:29:00.000Z');
    const row = crawledEventToRow(item, 'https://example.ir/x', 1, ['قم', 'شیراز']);
    expect(row).toMatchObject({ status: 'DRAFT', city: 'شیراز', tags: ['#نمایشگاه'] });
    expect(crawledEventToRow({ title: 'قمار' }, 'https://example.ir', 1, ['قم'])).toMatchObject({ city: 'نامشخص', startTime: null });
  });

  it('cannot be published without a city', async () => {
    const event = await newEvent(boss.id, { status: 'DRAFT', city: 'نامشخص' });
    expect((await boss.put(`/events/${event.id}`, { status: 'PUBLISHED' })).status).toBe(400);
    expect((await boss.put(`/events/${event.id}`, { status: 'PUBLISHED', city: 'یزد' })).status).toBe(200);
  });
});

describe('files', () => {
  it('are removed when nothing uses them', async () => {
    const send = async () => {
      const form = new FormData();
      form.append('file', new Blob([PNG], { type: 'image/png' }), 'a.png');
      const res = await sara.post('/upload', form);
      expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
      return res.body.url as string;
    };
    const [used, orphan] = [await send(), await send()];
    await sara.put(`/users/${sara.id}/profile`, { coverImage: used });
    await pruneUploads();
    expect(await db.select().from(uploads)).toHaveLength(2);
    await db.update(uploads).set({ createdAt: new Date(Date.now() - 3 * DAY) });
    await pruneUploads();
    expect((await db.select().from(uploads)).map(u => `/uploads/${u.name}`)).toEqual([used]);
    expect((await file(orphan)).length).toBe(0);
    expect((await file(used)).length).toBeGreaterThan(20);
  });
});

describe('pages', () => {
  const html = '<html><head><title>x</title></head><body></body></html>';
  it('answer 404 for what is not there, and keep odd titles as they are', async () => {
    const event = await newEvent(olga.id, { title: "Win $& $' more" });
    const page = await injectPageMeta(html, `/events/${event.id}/`, 'https://m.ir');
    expect(page.status).toBe(200);
    expect(page.html).toContain('<title>Win $&amp; $&#39; more | می‌ونت</title>');
    expect(page.html).toContain(`<link rel="canonical" href="https://m.ir/events/${event.id}">`);
    for (const p of ['/events/999', '/events/x', '/nothing', '/places/1']) expect((await injectPageMeta(html, p, '')).status, p).toBe(404);
    for (const p of ['/', '/tickets', '/support/3', '/terms', '/login']) expect((await injectPageMeta(html, p, '')).status, p).toBe(200);
    expect(await sitemapXml('https://m.ir')).toContain(`https://m.ir/events/${event.id}<`);
    expect(pagePolicy('<script>a()</script><script src="/x.js"></script>')).toMatch(/script-src 'self' 'sha256-[^']+'; /);
  });

  it('survive a malformed cookie or address', async () => {
    const c = new Client();
    c.cookie = 'mevent_session=%zz';
    expect((await c.get('/auth/me')).body.data).toBeNull();
    expect((await c.get('/events/%zz')).status).toBe(400);
  });
});

describe('trips and chats', () => {
  it('keeps trips private until shared', async () => {
    const saved = (await sara.post('/trips', { data: { city: 'یزد', events: [] } })).body.data;
    expect((await olga.get(`/trips/${saved.id}`)).status).toBe(404);
    await sara.post('/trips', { id: saved.id, isPublic: true, data: { city: 'یزد', events: [] } });
    expect((await olga.get(`/trips/${saved.id}`)).status).toBe(200);
    await db.insert(trips).values(Array.from({ length: 49 }, (_, i) => ({ id: `t-${i}`, userId: sara.id, title: 'x', city: 'x', data: {} })));
    expect((await sara.post('/trips', { data: { city: 'یزد', events: [] } })).status).toBe(429);
  });

  it('shows the latest messages first and older ones on request', async () => {
    const event = await newEvent(olga.id);
    const [post] = await db.insert(companionPosts).values({ eventId: event.id, userId: sara.id }).returning();
    const [r] = await db.insert(companionRequests).values({ postId: post.id, fromUserId: olga.id, status: 'ACCEPTED' }).returning();
    await db.insert(companionMessages).values(Array.from({ length: 250 }, (_, i) => ({ requestId: r.id, authorId: sara.id, body: `m${i + 1}` })));
    const last = (await olga.get(`/together/${r.id}`)).body.data;
    expect([last.messages.length, last.messages[0].body, last.messages.at(-1).body, last.hasOlder]).toEqual([200, 'm51', 'm250', true]);
    const older = (await olga.get(`/together/${r.id}?before=${last.messages[0].id}`)).body.data;
    expect([older.messages.length, older.messages[0].body, older.hasOlder]).toEqual([50, 'm1', false]);
  });
});

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
