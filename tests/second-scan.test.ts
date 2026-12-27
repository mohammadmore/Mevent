import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditLog, events, hubMembers, hubs, interactions, orders, otpCodes, reports, tickets, ticketTransfers, users, waitlistEntries } from '../src/db/schema.ts';
import { reportSuccess } from '../src/lib/dependencies.ts';
import { PAYMENT_DEPENDENCY } from '../src/lib/payments.ts';
import { settleGatewayOrders } from '../src/server/routes/commerce.ts';
import { nudgeWaitlist } from '../src/server/waitlist.ts';
import { createRateLimiter } from '../src/server/infra.ts';
import { Client, DAY, db, emptyDatabase, eventually, member, newEvent, points, smsSignIn, startApp, stopApp } from './helpers.ts';
import { startZarinpal } from './zarinpal.ts';

let gateway: Awaited<ReturnType<typeof startZarinpal>>;
let olga: Client, sara: Client, boss: Client;

beforeAll(async () => { gateway = await startZarinpal(); await startApp(); });
afterAll(async () => { await stopApp(); await gateway.close(); });
beforeEach(async () => {
  reportSuccess(PAYMENT_DEPENDENCY);
  await emptyDatabase();
  Object.assign(gateway, { requests: [], verified: [], refuseRequests: false, onVerify: async () => true });
  [olga, sara, boss] = await Promise.all([member('olga', 'ORGANIZER', { kycStatus: 'VERIFIED' }), member('sara'), member('boss', 'ADMIN')]);
});

type Notice = { title: string; body: string; type: string };
const inbox = async (client: Client) => (await client.get('/notifications')).body.data as Notice[];
const told = (client: Client, text: string) => eventually(() => inbox(client), list => list.some(n => (n.title + n.body).includes(text)));
const rsvp = (client: Client, eventId: number) => client.post('/interactions', { eventId, type: 'RSVP' });
const order = async (client: Client, eventId: number, pay = true) => {
  const res = await client.post('/orders', { eventId });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const [row] = await db.select().from(orders).where(eq(orders.id, res.body.data.orderId));
  if (pay && res.body.needsPayment) await new Client().get(`/payments/zarinpal/callback?Authority=${row.authority}&Status=OK`);
  return row;
};
const ticketOf = async (client: Client) => (await db.select().from(tickets).where(eq(tickets.userId, client.id)))[0];

describe('payments', () => {
  it('settles the other orders when the gateway has no clear answer about one of them', async () => {
    const event = await newEvent(olga.id, { cost: 100_000 });
    const [stuck, fine] = [await order(sara, event.id, false), await order(boss, event.id, false)];
    await db.update(orders).set({ expiresAt: new Date(Date.now() - 1000) });
    gateway.onVerify = async authority => (authority === stuck.authority ? 'UNSURE' : true);
    await settleGatewayOrders();
    const status = Object.fromEntries((await db.select().from(orders)).map(o => [o.id, o.status]));
    expect(status[fine.id]).toBe('PAID');
    expect(status[stuck.id]).not.toBe('PAID');
  });

  it('shows amounts of an event sold in rials as toman in notices and totals', async () => {
    const event = await newEvent(olga.id, { cost: 500_000, currency: 'IRR' });
    await order(sara, event.id);
    const cancelled = await olga.post(`/organizer/events/${event.id}/cancel`, { reason: 'باران شدید' });
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
    expect(cancelled.body.refundTotal ?? cancelled.body.data?.refundTotal).toBe(50_000);
    const list = await boss.get('/admin/refunds');
    expect(JSON.stringify(list.body)).toContain('"currency":"IRR"');
    expect(JSON.stringify({ ...list.body, data: null })).toContain('50000');
  });

  it('keeps the currency once something was sold', async () => {
    const event = await newEvent(olga.id, { cost: 100_000 });
    expect((await olga.put(`/events/${event.id}`, { currency: 'IRR', cost: 1_000_000 })).status).toBe(200);
    await order(sara, event.id);
    expect((await olga.put(`/events/${event.id}`, { currency: 'IRT' })).body.code).toBe('CURRENCY_LOCKED');
    expect((await olga.put(`/events/${event.id}`, { currency: 'IRR', title: 'نام تازه' })).status).toBe(200);
  });

  it('keeps the place of someone who was let in and gives back their other ticket', async () => {
    const event = await newEvent(olga.id, { cost: 100_000 });
    await order(sara, event.id);
    const first = await ticketOf(sara);
    await db.update(tickets).set({ status: 'USED', usedAt: new Date() }).where(eq(tickets.id, first.id));
    const { id: _, code: __, ...copy } = first as any;
    const [second] = await db.insert(tickets).values({ ...copy, status: 'ACTIVE', usedAt: null }).returning();
    const going = async () => (await db.select().from(interactions).where(and(eq(interactions.userId, sara.id), eq(interactions.type, 'RSVP')))).length;
    expect(await going()).toBe(1);
    expect((await sara.post(`/tickets/${second.id}/cancel`)).status).toBe(200);
    expect(await going()).toBe(1);
  });

  it('takes a reward back even when the points were spent, and settles it from the next one', async () => {
    const event = await newEvent(olga.id);
    await rsvp(sara, event.id);
    const reward = await points(sara.id);
    expect(reward).toBeGreaterThan(0);
    await db.update(users).set({ points: 0 }).where(eq(users.id, sara.id));
    await rsvp(sara, event.id);
    expect(await points(sara.id)).toBe(-reward);
    const paid = await newEvent(olga.id, { cost: 100_000 });
    const res = await sara.post('/orders', { eventId: paid.id, usePoints: true });
    expect(res.body.data).toMatchObject({ pointsUsed: 0, amount: 100_000 });
    expect((await sara.get('/users/me/points')).body.data.level.progress).toBe(0);
  });
});

describe('at the door', () => {
  it('knows an entry again that was sent twice because the first answer got lost', async () => {
    const event = await newEvent(olga.id, { cost: 100_000 });
    await order(sara, event.id);
    const { code } = await ticketOf(sara);
    const scannedAt = new Date(Date.now() - 6000).toISOString();
    expect((await olga.post(`/organizer/events/${event.id}/checkin`, { code, scannedAt })).status).toBe(200);
    const again = await olga.post(`/organizer/events/${event.id}/checkin/sync`, { scans: [{ code, scannedAt }] });
    expect(again.body.data.results[0].result).not.toBe('DUPLICATE');
    const other = await olga.post(`/organizer/events/${event.id}/checkin/sync`, { scans: [{ code, scannedAt: new Date().toISOString() }] });
    expect(other.body.data.results[0].result).toBe('DUPLICATE');
  });
});

describe('what others can learn about a person', () => {
  it('says nothing about the owner of a number a friend request was sent to', async () => {
    const { client: nima } = await smsSignIn('09121112233', { name: 'نیما راستگو' });
    await sara.post('/friends/request', { phone: '09121112233' });
    await sara.post('/friends/request', { phone: '09121112244' });
    const mine = await sara.get('/friends');
    expect(mine.status).toBe(200);
    expect(JSON.stringify(mine.body)).not.toContain('نیما');
    expect(mine.body.data).not.toHaveProperty('outgoing');
    expect((await nima.get('/friends')).body.data.incoming).toHaveLength(1);
  });

  it('shows public pages only for organizers, and first names in the leaderboard', async () => {
    await db.update(users).set({ name: 'سارا محمدی', points: 500 }).where(eq(users.id, sara.id));
    const guest = new Client();
    expect((await guest.get(`/users/${sara.id}/profile`)).status).toBe(404);
    expect((await boss.get(`/users/${sara.id}/profile`)).status).toBe(200);
    expect((await sara.get(`/users/${sara.id}/profile`)).status).toBe(200);
    expect((await guest.get(`/users/${olga.id}/profile`)).status).toBe(200);
    const board = (await guest.get('/users/leaderboard')).body.data;
    const row = board.find((u: any) => u.id === sara.id);
    expect(row.name).toBe('سارا');
    expect(Object.keys(row).sort()).toEqual(['id', 'level', 'name', 'points']);
  });

  it('gives a new invite link on request, and after a friend is removed', async () => {
    const code = async () => (await sara.get('/friends')).body.data.inviteCode as string;
    const nima = await member('nima');
    const first = await code();
    expect((await nima.post('/friends/by-code', { code: first })).status).toBe(200);
    expect((await sara.del(`/friends/${nima.id}`)).status).toBe(200);
    const second = await code();
    expect(second).not.toBe(first);
    expect((await nima.post('/friends/by-code', { code: first })).status).toBe(404);
    const renewed = await sara.post('/friends/invite-code');
    expect(renewed.body.data.inviteCode).not.toBe(second);
    expect(await code()).toBe(renewed.body.data.inviteCode);
  });
});

describe('limits', () => {
  it('stops sending ticket after ticket to the same number', async () => {
    const event = await newEvent(olga.id, { cost: 100_000 });
    await order(sara, event.id);
    const ticket = await ticketOf(sara);
    const { client: nima } = await smsSignIn('09121112233');
    const answers: number[] = [];
    for (let i = 0; i < 4; i++) {
      const res = await sara.post(`/tickets/${ticket.id}/transfer`, { phone: '09121112233' });
      answers.push(res.status);
      const [open] = await db.select().from(ticketTransfers).where(eq(ticketTransfers.status, 'PENDING'));
      if (open) expect((await sara.post(`/transfers/${open.id}/cancel`)).status).toBe(200);
    }
    expect(answers.map(s => s < 300)).toEqual([true, true, true, false]);
    expect(answers[3]).toBe(429);
    await told(nima, 'پس گرفت');
    expect((await inbox(nima)).some(n => n.title.includes('پس گرفته'))).toBe(true);
  });

  it('counts guesses made at the same moment', async () => {
    const guest = new Client();
    const sent = await guest.post('/auth/otp/request', { phone: '09123334455' });
    const wrong = sent.body.devCode === '111111' ? '222222' : '111111';
    const res = await Promise.all(Array.from({ length: 12 }, () => new Client().post('/auth/otp/verify', { phone: '09123334455', code: wrong })));
    expect(res.every(r => r.status >= 400)).toBe(true);
    expect((await db.select().from(otpCodes))[0].attempts).toBe(5);
    expect((await guest.post('/auth/otp/verify', { phone: '09123334455', code: sent.body.devCode })).status).toBeGreaterThanOrEqual(400);
  });

  it('leaves the owner of a number able to sign in when someone else used up their codes', async () => {
    await db.insert(otpCodes).values(Array.from({ length: 5 }, (_, i) => ({
      phone: '09123334455', codeHash: 'x', ip: '203.0.113.9', expiresAt: new Date(), createdAt: new Date(Date.now() - (10 + i) * 60_000),
    })));
    expect((await new Client().post('/auth/otp/request', { phone: '09123334455' })).status).toBe(200);
  });

  it('counts signed-in people one by one, not per address', async () => {
    const limiter = createRateLimiter(`t${Date.now()}`, 0.002, 60_000, true); // times the multiplier of 1000: 2 a minute
    const ask = (userId?: number) => new Promise<number>(resolve => {
      const res: any = { setHeader() {}, status(code: number) { return { json: () => resolve(code) }; } };
      limiter({ ip: '10.0.0.1', headers: {}, socket: {}, dbUser: userId ? { id: userId } : undefined } as any, res, () => resolve(200));
    });
    expect([await ask(1), await ask(1), await ask(1), await ask(2), await ask()]).toEqual([200, 200, 429, 200, 200]);
  });

  it('answers odd query parameters instead of failing', async () => {
    const guest = new Client();
    for (const path of ['/events?city[]=a&city[]=b', '/events?q[a]=1', '/for-you?city[x]=1', '/free?city=a&city=b', '/events?limit[]=5']) {
      expect((await guest.get(path)).status, path).toBeLessThan(500);
    }
  });
});

describe('people who are coming', () => {
  it('hear that a free event got a price, disappeared, and came back', async () => {
    const event = await newEvent(olga.id);
    await rsvp(sara, event.id);
    expect((await olga.put(`/events/${event.id}`, { cost: 80_000 })).status).toBe(200);
    expect((await told(sara, 'پولی شد')).some(n => n.body.includes('سر جایش است'))).toBe(true);
    await boss.put(`/events/${event.id}`, { status: 'HIDDEN' });
    expect((await told(sara, 'برداشته شد')).some(n => n.title.includes('برداشته شد'))).toBe(true);
    await boss.put(`/events/${event.id}`, { status: 'PUBLISHED' });
    expect((await told(sara, 'دوباره روی سایت')).some(n => n.title.includes('دوباره روی سایت'))).toBe(true);
    const log = await eventually(() => db.select().from(auditLog), rows => rows.filter(r => r.action === 'event.edit').length === 2);
    expect(log.filter(r => r.action === 'event.edit')).toHaveLength(2);
  });

  it('hear about a hidden event that is deleted', async () => {
    const event = await newEvent(olga.id, { status: 'HIDDEN' });
    await db.update(events).set({ status: 'PUBLISHED' }).where(eq(events.id, event.id));
    await rsvp(sara, event.id);
    await db.update(events).set({ status: 'HIDDEN' }).where(eq(events.id, event.id));
    const before = (await inbox(sara)).length;
    expect((await boss.del(`/events/${event.id}`)).status).toBe(200);
    expect((await eventually(() => inbox(sara), l => l.length > before)).length).toBeGreaterThan(before);
  });

  it('get a free seat when the person before them waits for two', async () => {
    const event = await newEvent(olga.id, { cost: 100_000, capacity: 1 });
    await db.insert(waitlistEntries).values([{ eventId: event.id, userId: boss.id, quantity: 2 }, { eventId: event.id, userId: sara.id, quantity: 1 }]);
    await nudgeWaitlist(event.id);
    const rows = await eventually(() => db.select().from(waitlistEntries), r => r.some(e => e.status !== 'WAITING'));
    expect(rows.find(r => r.userId === sara.id)!.status).not.toBe('WAITING');
    expect(rows.find(r => r.userId === boss.id)!.status).toBe('WAITING');
  });
});

describe('groups, reports and the admin log', () => {
  it('lets an organizer put events only in groups they belong to', async () => {
    const [own, foreign] = await db.insert(hubs).values([{ name: 'اکیپ ما', type: 'عمومی', ownerId: sara.id }, { name: 'اکیپ دیگران', type: 'عمومی', ownerId: sara.id }]).returning();
    await db.insert(hubMembers).values({ hubId: own.id, userId: olga.id });
    const body = { title: 'شب شعر', startTime: new Date(Date.now() + 5 * DAY).toISOString() };
    expect((await olga.post('/events', { ...body, hubIds: [foreign.id] })).status).toBe(400);
    const made = await olga.post('/events', { ...body, hubIds: [own.id] });
    expect(made.status, JSON.stringify(made.body)).toBeLessThan(300);
    const id = made.body.data.id;
    expect((await olga.put(`/events/${id}`, { hubIds: [own.id, foreign.id] })).status).toBe(400);
    expect((await boss.put(`/events/${id}`, { hubIds: [own.id, foreign.id] })).status).toBe(200);
    // Already there: the organizer can keep it while changing something else.
    expect((await olga.put(`/events/${id}`, { hubIds: [own.id, foreign.id], title: 'شب شعر ۲' })).status).toBe(200);
  });

  it('tells the admins about a reported person, and keeps the newest details', async () => {
    expect((await sara.post(`/users/${olga.id}/report`, { reason: 'مزاحمت', details: 'بار اول' })).status).toBeLessThan(300);
    expect((await told(boss, 'گزارش تخلف')).some(n => n.title.includes('گزارش تخلف'))).toBe(true);
    await sara.post(`/users/${olga.id}/report`, { reason: 'مزاحمت', details: 'بار دوم' });
    expect((await db.select().from(reports))[0].details).toBe('بار دوم');
  });

  it('records what an admin changes for someone else outside the admin pages', async () => {
    expect((await boss.post(`/users/${sara.id}/points`, { points: 50 })).status).toBe(200);
    expect((await boss.put(`/users/${sara.id}/profile`, { name: 'سارا' })).status).toBe(200);
    await boss.put(`/users/${boss.id}/profile`, { name: 'مدیر' });
    const log = await eventually(() => db.select().from(auditLog), rows => rows.length >= 2);
    expect(log.map(r => [r.action, r.target]).sort()).toEqual([['POST users/:id/points', String(sara.id)], ['PUT users/:id/profile', String(sara.id)]]);
  });
});
