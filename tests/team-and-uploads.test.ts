import fs from 'fs';
import path from 'path';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { events, notifications, tickets, users } from '../src/db/schema.ts';
import { stripImageMetadata } from '../src/lib/imageMetadata.ts';
import { UPLOAD_DIR } from '../src/lib/storage.ts';
import { Client, db, emptyDatabase, eventually, file, member, newEvent, startApp, stopApp } from './helpers.ts';

beforeAll(startApp);
beforeEach(emptyDatabase);
afterAll(stopApp);

describe('co-organizers', () => {
  let olga: Client, helper: Client, stranger: Client;
  let event: typeof events.$inferSelect;
  beforeEach(async () => {
    [olga, helper, stranger] = await Promise.all([member('olga', 'ORGANIZER', { kycStatus: 'VERIFIED' }), member('helper', 'ORGANIZER'), member('stranger', 'ORGANIZER')]);
    event = await newEvent(olga.id, { cost: 1000, coOrganizerIds: [helper.id], status: 'DRAFT' });
    await db.insert(tickets).values({ userId: stranger.id, eventId: event.id, amount: 1000, status: 'ACTIVE', code: 'ABCDEFGHJK' });
  });
  const current = async () => (await db.select().from(events).where(eq(events.id, event.id)))[0];

  it('run the event: list, draft, edit, numbers, guests and check-in', async () => {
    expect((await helper.get(`/organizer/events?userId=${helper.id}&team=1`)).body.data.map((e: any) => e.id)).toEqual([event.id]);
    expect((await helper.get(`/events/${event.id}`)).status).toBe(200);
    // The form sends every field, unchanged ones included.
    expect((await helper.put(`/events/${event.id}`, { title: 'تازه', cost: 1000, currency: 'IRT', ticketUrl: '', coOrganizerIds: [helper.id] })).status).toBe(200);
    expect((await current()).title).toBe('تازه');
    for (const path of ['stats', 'attendees', 'checkin-manifest']) expect((await helper.get(`/organizer/events/${event.id}/${path}`)).status, path).toBe(200);
    expect((await helper.post(`/organizer/events/${event.id}/checkin`, { code: 'ABCDEFGHJK' })).status).toBe(200);
    expect((await helper.post(`/organizer/events/${event.id}/checkin/sync`, { scans: [] })).status).toBe(200);
  });

  it('do not touch price, sale link, publishing, team, timing or the event itself', async () => {
    for (const change of [{ cost: 0 }, { cost: 9999 }, { currency: 'USD' }, { ticketUrl: 'https://evil.example' }, { status: 'PUBLISHED' }, { coOrganizerIds: [helper.id, stranger.id] }, { coOrganizerIds: [] }]) {
      expect((await helper.put(`/events/${event.id}`, change)).status, JSON.stringify(change)).toBe(403);
    }
    expect((await helper.del(`/events/${event.id}`)).status).toBe(403);
    expect((await helper.post(`/organizer/events/${event.id}/cancel`, { reason: 'دلیل کافی' })).status).toBe(403);
    expect((await helper.post(`/organizer/events/${event.id}/postpone`, { startTime: new Date(Date.now() + 1e9).toISOString() })).status).toBe(403);
    expect((await helper.post('/organizer/coupons', { code: 'MINE', type: 'PERCENT', value: 90, scope: 'EVENT', eventId: event.id })).status).toBe(404);
    expect(await current()).toMatchObject({ cost: 1000, status: 'DRAFT', coOrganizerIds: [helper.id] });
  });

  it('lose access when removed or no longer organizers; others never have it', async () => {
    const stats = (c: Client) => c.get(`/organizer/events/${event.id}/stats`).then(r => r.status);
    expect(await stats(stranger)).toBe(403);
    expect((await stranger.put(`/events/${event.id}`, { title: 'x' })).status).toBe(403);
    expect((await stranger.get(`/organizer/events?userId=${helper.id}&team=1`)).body.data).toEqual([]);
    await db.update(users).set({ role: 'USER' }).where(eq(users.id, helper.id));
    expect(await stats(helper)).toBe(403);
    await db.update(users).set({ role: 'ORGANIZER' }).where(eq(users.id, helper.id));
    await olga.put(`/events/${event.id}`, { coOrganizerIds: [] });
    expect(await stats(helper)).toBe(403);
  });

  it('must be organizers, and are told about it', async () => {
    const plain = await member('plain');
    expect((await olga.put(`/events/${event.id}`, { coOrganizerIds: [plain.id] })).status).toBe(400);
    expect((await olga.put(`/events/${event.id}`, { coOrganizerIds: [99999] })).status).toBe(400);
    expect((await olga.put(`/events/${event.id}`, { coOrganizerIds: [helper.id, stranger.id, stranger.id, olga.id] })).status).toBe(200);
    expect((await current()).coOrganizerIds).toEqual([helper.id, stranger.id]);
    const told = await eventually(() => db.select().from(notifications).where(eq(notifications.type, 'EVENT_CHANGE')), rows => rows.length > 0);
    expect(told.map(n => n.userId)).toEqual([stranger.id]);
  });
});

describe('hidden data in pictures', () => {
  const types = { 'gps.jpg': 'image/jpeg', 'gps.png': 'image/png', 'gps.webp': 'image/webp', 'gps.gif': 'image/gif' };
  const read = (name: string) => fs.readFileSync(path.join('tests/fixtures', name));
  const send = (c: Client, url: string, data: Buffer, type: string) => {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(data)], { type }), 'photo');
    return c.post(url, form);
  };
  const saved: string[] = [];
  afterAll(() => { for (const name of saved) fs.rmSync(path.join(UPLOAD_DIR, name), { force: true }); });

  it.each(Object.entries(types))('is removed from %s before it is published', async (name, type) => {
    const original = read(name);
    expect(original.includes('Secret')).toBe(true);
    const c = await member('sara');
    const res = await send(c, '/upload', original, type);
    expect(res.status).toBe(200);
    saved.push(res.body.url.split('/').pop());
    const published = await file(res.body.url);
    expect(published.length).toBeGreaterThan(100);
    expect(published.includes('Secret')).toBe(false);
    // Cleaning a clean picture changes nothing: everything needed to show it is still there.
    expect(stripImageMetadata(published, type)!.equals(published)).toBe(true);
  });

  it('is removed from identity documents too', async () => {
    const c = await member('sara', 'ORGANIZER');
    const res = await send(c, '/kyc/documents', read('gps.jpg'), 'image/jpeg');
    expect(res.status).toBe(201);
    const name = `private/${res.body.data.name}`;
    saved.push(name);
    expect(fs.readFileSync(path.join(UPLOAD_DIR, name)).includes('Secret')).toBe(false);
  });

  it('refuses files that only claim to be pictures', async () => {
    const c = await member('sara');
    for (const type of Object.values(types)) {
      expect((await send(c, '/upload', Buffer.from('<script>alert(1)</script>'.repeat(20)), type)).status).toBe(400);
    }
    for (const [name, type] of Object.entries(types)) {
      for (const cut of [1, 9, 30]) expect(stripImageMetadata(read(name).subarray(0, cut), type)).toBeNull();
    }
  });
});
