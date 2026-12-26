import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { coupons, events, orders, refunds, tickets, users, waitlistEntries } from '../src/db/schema.ts';
import { expireStaleOrders, settleGatewayOrders } from '../src/server/routes/commerce.ts';
import { Client, DAY, db, emptyDatabase, eventually, member, newEvent, points, startApp, stopApp } from './helpers.ts';
import { reportSuccess } from '../src/lib/dependencies.ts';
import { PAYMENT_DEPENDENCY } from '../src/lib/payments.ts';
import { startZarinpal } from './zarinpal.ts';

let gateway: Awaited<ReturnType<typeof startZarinpal>>;
let olga: Client, buyer: Client, boss: Client;

beforeAll(async () => { gateway = await startZarinpal(); await startApp(); });
afterAll(async () => { await stopApp(); await gateway.close(); });
beforeEach(async () => {
  reportSuccess(PAYMENT_DEPENDENCY); // a test that broke the gateway must not affect the next one
  await emptyDatabase();
  Object.assign(gateway, { requests: [], verified: [], refuseRequests: false, onVerify: async () => true });
  [olga, buyer, boss] = await Promise.all([member('olga', 'ORGANIZER', { kycStatus: 'VERIFIED' }), member('buyer'), member('boss', 'ADMIN')]);
});

const paidEvent = (over: Partial<typeof events.$inferInsert> = {}) => newEvent(olga.id, { cost: 100_000, ...over });
const orderOf = async (id: number) => (await db.select().from(orders).where(eq(orders.id, id)))[0];
const ticketsOf = (orderId: number) => db.select().from(tickets).where(eq(tickets.orderId, orderId)).orderBy(tickets.id);
const seats = async (eventId: number) => (await olga.get(`/organizer/events/${eventId}/stats`)).body.data.seatsLeft;
const comeBack = (authority: string, status = 'OK') => new Client().get(`/payments/zarinpal/callback?Authority=${authority}&Status=${status}`);
const authorityOf = async (orderId: number) => (await orderOf(orderId)).authority!;

/** Checks out; with `pay`, also returns from the gateway. */
async function buy(eventId: number, body: object = {}, { client = buyer, pay = true } = {}) {
  const res = await client.post('/orders', { eventId, ...body });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const orderId = res.body.data.orderId as number;
  if (pay && res.body.needsPayment) expect((await comeBack(await authorityOf(orderId))).location).toContain('payment=success');
  return { orderId, ...res.body.data };
}

describe('buying', () => {
  it('holds the seat, asks the gateway for the server\'s price in rials, and issues the ticket after verification', async () => {
    const event = await paidEvent();
    const res = await buyer.post('/orders', { eventId: event.id, amount: 1, cost: 1 });
    expect(res.body).toMatchObject({ needsPayment: true, data: { amount: 100_000, status: 'PENDING' } });
    expect(gateway.requests[0].amount).toBe(1_000_000);
    const { orderId } = res.body.data;
    expect((await ticketsOf(orderId))[0].status).toBe('PENDING_PAYMENT');
    expect(await seats(event.id)).toBe(9);

    expect((await comeBack(await authorityOf(orderId))).location).toContain('payment=success');
    expect(await orderOf(orderId)).toMatchObject({ status: 'PAID', refId: '777' });
    expect((await ticketsOf(orderId))[0]).toMatchObject({ status: 'ACTIVE', paymentStatus: 'PAID', amount: 100_000 });
    expect(await seats(event.id)).toBe(9);
  });

  it('counts a payment once when the browser comes back several times', async () => {
    const event = await paidEvent();
    const { orderId } = await buy(event.id, {}, { pay: false });
    const authority = await authorityOf(orderId);
    await Promise.all([comeBack(authority), comeBack(authority), comeBack(authority)]);
    expect(await ticketsOf(orderId)).toHaveLength(1);
    expect(await points(buyer.id)).toBe(50);
  });

  it('issues nothing when the payment is cancelled, refused or unknown', async () => {
    const event = await paidEvent();
    const cancelled = await buy(event.id, {}, { pay: false });
    expect((await comeBack(await authorityOf(cancelled.orderId), 'NOK')).location).toContain('payment=failed');
    gateway.onVerify = async () => false;
    const refused = await buy(event.id, {}, { pay: false });
    expect((await comeBack(await authorityOf(refused.orderId))).location).toContain('payment=failed');
    for (const o of [cancelled, refused]) expect((await ticketsOf(o.orderId))[0].status).toBe('CANCELLED');
    expect((await comeBack('A-made-up')).location).toContain('payment=unknown');
    expect(await seats(event.id)).toBe(10);
  });

  it('gives the seat back when the gateway cannot start a payment', async () => {
    gateway.refuseRequests = true;
    const event = await paidEvent();
    expect((await buyer.post('/orders', { eventId: event.id })).status).toBe(502);
    expect(await seats(event.id)).toBe(10);
  });

  it('never sells more seats than there are, even at the same moment', async () => {
    const event = await paidEvent({ capacity: 2 });
    const people = await Promise.all(['a_one', 'b_two', 'c_three', 'd_four', 'e_five'].map(n => member(n)));
    const answers = await Promise.all(people.map(p => p.post('/orders', { eventId: event.id })));
    expect(answers.filter(a => a.status === 201)).toHaveLength(2);
    expect(await seats(event.id)).toBe(0);
  });

  it('refuses events that are free, over, unpublished or sold elsewhere, and visitors', async () => {
    const wrong = [{ cost: 0 }, { startTime: new Date(Date.now() - DAY) }, { status: 'DRAFT' }, { status: 'CANCELLED' }, { ticketUrl: 'https://example.com' }];
    for (const over of wrong) {
      const event = await paidEvent(over);
      expect([400, 404], JSON.stringify(over)).toContain((await buyer.post('/orders', { eventId: event.id })).status);
    }
    expect((await new Client().post('/orders', { eventId: (await paidEvent()).id })).status).toBe(401);
    expect(gateway.requests).toHaveLength(0);
  });

  it('lets only verified organizers sell', async () => {
    const other = await member('other', 'ORGANIZER');
    const body = { title: 'پولی', cost: 5000, startTime: new Date(Date.now() + DAY).toISOString() };
    expect((await other.post('/events', body)).body.code).toBe('KYC_REQUIRED');
    expect((await olga.post('/events', body)).status).toBe(201);
  });

  it('frees the seats, points and code of an unpaid order when its time is up', async () => {
    const event = await paidEvent();
    await db.update(users).set({ points: 1000 }).where(eq(users.id, buyer.id));
    await olga.post('/organizer/coupons', { code: 'OFF10', type: 'PERCENT', value: 10, scope: 'ORGANIZER' });
    const { orderId, pointsUsed } = await buy(event.id, { usePoints: true, couponCode: 'OFF10' }, { pay: false });
    expect(pointsUsed).toBe(1000);
    expect(await points(buyer.id)).toBe(0);
    await db.update(orders).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(orders.id, orderId));
    // The gateway is asked first: the buyer may have paid and closed the browser.
    await expireStaleOrders();
    expect((await orderOf(orderId)).status).toBe('PENDING');
    gateway.onVerify = async () => false;
    await settleGatewayOrders();
    expect((await orderOf(orderId)).status).toBe('EXPIRED');
    expect([await seats(event.id), await points(buyer.id), (await db.select().from(coupons))[0].usedCount]).toEqual([10, 1000, 0]);
  });
});

describe('discounts', () => {
  it('takes 10% off the friend\'s ticket and splits the discount so that the tickets add up to the payment', async () => {
    const event = await paidEvent();
    await db.update(users).set({ points: 333 }).where(eq(users.id, buyer.id));
    await olga.post('/organizer/coupons', { code: 'OFF15', type: 'PERCENT', value: 15, scope: 'ORGANIZER' });
    const order = await buy(event.id, { plusOne: true, usePoints: true, couponCode: 'off15' });
    // 190,000 - 15% (28,500) - 333 points (3,330)
    expect(order).toMatchObject({ amount: 158_170, couponDiscount: 28_500, pointsUsed: 333 });
    const rows = await ticketsOf(order.orderId);
    expect(rows).toHaveLength(2);
    expect(rows.reduce((sum, t) => sum + t.amount, 0)).toBe(158_170);
  });

  it('covers at most half of the price with points', async () => {
    const event = await paidEvent();
    await db.update(users).set({ points: 1_000_000 }).where(eq(users.id, buyer.id));
    expect(await buy(event.id, { usePoints: true })).toMatchObject({ amount: 50_000, pointsUsed: 5000 });
  });

  it('issues a fully discounted ticket without the gateway', async () => {
    const event = await paidEvent();
    await olga.post('/organizer/coupons', { code: 'FREE', type: 'PERCENT', value: 100, scope: 'ORGANIZER' });
    expect(await buy(event.id, { couponCode: 'FREE' })).toMatchObject({ amount: 0, status: 'PAID' });
    expect(gateway.requests).toHaveLength(0);
  });

  it('respects the limits of a code and whose events it is for', async () => {
    const other = await member('other', 'ORGANIZER', { kycStatus: 'VERIFIED' });
    const event = await paidEvent();
    await other.post('/organizer/coupons', { code: 'THEIRS', type: 'PERCENT', value: 50, scope: 'ORGANIZER' });
    expect((await buyer.post('/orders', { eventId: event.id, couponCode: 'THEIRS' })).body.code).toBe('COUPON_INVALID');
    await olga.post('/organizer/coupons', { code: 'ONCE', type: 'AMOUNT', value: 1000, maxUses: 1, scope: 'ORGANIZER' });
    const answers = await Promise.all([buyer, boss].map(c => c.post('/orders', { eventId: event.id, couponCode: 'ONCE' })));
    expect(answers.map(a => a.status).sort()).toEqual([201, 400]);
  });
});

describe('cancelling and refunds', () => {
  const cancelFirst = async (orderId: number, client = buyer) => client.post(`/tickets/${(await ticketsOf(orderId))[0].id}/cancel`);
  const queue = async () => (await boss.get('/admin/refunds')).body.data;

  it('queues exactly what was paid, gives back points and code, and frees the seat', async () => {
    const event = await paidEvent();
    await db.update(users).set({ points: 1000 }).where(eq(users.id, buyer.id));
    await olga.post('/organizer/coupons', { code: 'OFF10', type: 'PERCENT', value: 10, scope: 'ORGANIZER' });
    const { orderId, amount } = await buy(event.id, { usePoints: true, couponCode: 'OFF10' });
    expect(amount).toBe(80_000);
    expect((await cancelFirst(orderId)).body.refund).toBe('REQUESTED');
    expect(await db.select().from(refunds)).toMatchObject([{ orderId, amount: 80_000, status: 'REQUESTED', reason: 'USER_CANCEL' }]);
    expect([await seats(event.id), await points(buyer.id), (await db.select().from(coupons))[0].usedCount]).toEqual([10, 1000, 0]);
    expect((await cancelFirst(orderId)).status).toBe(400); // not twice
    expect(await db.select().from(refunds)).toHaveLength(1);
  });

  it('refunds one of two tickets, then the other, without losing or adding a toman', async () => {
    const event = await paidEvent();
    const { orderId, amount } = await buy(event.id, { plusOne: true });
    await cancelFirst(orderId);
    expect((await orderOf(orderId)).status).toBe('PAID');
    const [, second] = await ticketsOf(orderId);
    await buyer.post(`/tickets/${second.id}/cancel`);
    const rows = await db.select().from(refunds);
    expect(rows.reduce((sum, r) => sum + r.amount, 0)).toBe(amount);
    expect((await orderOf(orderId)).status).toBe('REFUND_REQUESTED');
  });

  it('is marked paid by an admin, once, and the buyer sees it', async () => {
    const event = await paidEvent();
    const { orderId } = await buy(event.id);
    await cancelFirst(orderId);
    const [{ refund }] = await queue();
    expect((await buyer.post('/admin/refunds/mark-paid', { ids: [refund.id] })).status).toBe(403);
    expect((await boss.post('/admin/refunds/mark-paid', { ids: [refund.id] })).body.data.paid).toBe(1);
    expect((await boss.post('/admin/refunds/mark-paid', { ids: [refund.id] })).body.data.paid).toBe(0);
    expect((await orderOf(orderId)).status).toBe('REFUNDED');
    expect(await queue()).toHaveLength(0);
    expect((await buyer.get(`/users/${buyer.id}/tickets`)).body.data[0].refund.status).toBe('PAID');
  });

  it('closes two hours before the start, and is only for the holder', async () => {
    const event = await paidEvent();
    const { orderId } = await buy(event.id);
    expect((await cancelFirst(orderId, olga)).status).toBe(404);
    await db.update(events).set({ startTime: new Date(Date.now() + 3600_000) }).where(eq(events.id, event.id));
    expect((await cancelFirst(orderId)).status).toBe(400);
    expect(await db.select().from(refunds)).toHaveLength(0);
  });

  it('refunds everyone when the organizer cancels, and releases unpaid orders', async () => {
    const event = await paidEvent();
    const paid = await buy(event.id, { plusOne: true });
    const second = await member('second');
    const unpaid = await buy(event.id, {}, { client: second, pay: false });
    expect((await buyer.post(`/organizer/events/${event.id}/cancel`, { reason: 'بیماری هنرمند' })).status).toBe(403);
    const res = await olga.post(`/organizer/events/${event.id}/cancel`, { reason: 'بیماری هنرمند' });
    expect(res.body.data).toMatchObject({ ticketsCancelled: 2, refundTotal: 190_000 });
    expect((await orderOf(paid.orderId)).status).toBe('REFUND_REQUESTED');
    expect((await orderOf(unpaid.orderId)).status).toBe('CANCELLED');
    expect((await olga.post(`/organizer/events/${event.id}/cancel`, { reason: 'بیماری هنرمند' })).status).toBe(400);
    expect(await db.select().from(refunds)).toHaveLength(1);
  });

  it('refunds a payment that finishes after its order was released', async () => {
    const event = await paidEvent();
    const { orderId } = await buy(event.id, {}, { pay: false });
    // The event is cancelled while the gateway is confirming the money.
    gateway.onVerify = async () => { await olga.post(`/organizer/events/${event.id}/cancel`, { reason: 'بیماری هنرمند' }); return true; };
    expect((await comeBack(await authorityOf(orderId))).location).toContain('payment=refund');
    expect((await ticketsOf(orderId))[0].status).toBe('CANCELLED');
    expect(await orderOf(orderId)).toMatchObject({ status: 'REFUND_REQUESTED', refId: '777' });
    expect(await db.select().from(refunds)).toMatchObject([{ amount: 100_000, status: 'REQUESTED', reason: 'EVENT_CANCELLED' }]);
  });

  it('keeps events with payment records from being deleted', async () => {
    const event = await paidEvent();
    const { orderId } = await buy(event.id);
    expect((await olga.del(`/events/${event.id}`)).status).toBe(409);
    await cancelFirst(orderId);
    expect((await olga.del(`/events/${event.id}`)).status).toBe(409);
    expect(await db.select().from(refunds)).toHaveLength(1);
    expect((await olga.del(`/events/${(await paidEvent()).id}`)).status).toBe(200);
  });

  it('offers a freed seat to the next person waiting', async () => {
    const event = await paidEvent({ capacity: 1 });
    const { orderId } = await buy(event.id);
    const next = await member('next_one');
    expect((await next.post(`/events/${event.id}/waitlist`)).status).toBeLessThan(300);
    await cancelFirst(orderId);
    const [entry] = await eventually(() => db.select().from(waitlistEntries), rows => rows[0]?.status === 'OFFERED');
    expect(entry).toMatchObject({ userId: next.id, status: 'OFFERED' });
    expect((await boss.post('/orders', { eventId: event.id })).status).toBe(400); // held for them
    await buy(event.id, {}, { client: next });
  });
});

describe('at the door', () => {
  it('lets a ticket in once, and only at its own event', async () => {
    const event = await paidEvent();
    const other = await paidEvent();
    const { orderId } = await buy(event.id);
    const [{ code }] = await ticketsOf(orderId);
    expect((await olga.post(`/organizer/events/${other.id}/checkin`, { code })).status).toBe(404);
    expect((await olga.post(`/organizer/events/${event.id}/checkin`, { code: code!.toLowerCase() })).status).toBe(200);
    expect((await olga.post(`/organizer/events/${event.id}/checkin`, { code })).status).toBe(409);
    expect((await buyer.post(`/tickets/${(await ticketsOf(orderId))[0].id}/cancel`)).status).toBe(400); // used: no refund
  });

  it('accepts neither unpaid nor cancelled tickets', async () => {
    const event = await paidEvent();
    const unpaid = await buy(event.id, {}, { pay: false });
    const cancelled = await buy(event.id);
    await buyer.post(`/tickets/${(await ticketsOf(cancelled.orderId))[0].id}/cancel`);
    for (const o of [unpaid, cancelled]) {
      expect((await olga.post(`/organizer/events/${event.id}/checkin`, { code: (await ticketsOf(o.orderId))[0].code })).status).toBe(400);
    }
  });
});

describe('payments the gateway is slow or silent about', () => {
  const overdue = (orderId: number) => db.update(orders).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(orders.id, orderId));

  it('keeps the seat while the answer is unknown, and issues the ticket once it is known', async () => {
    const event = await paidEvent({ capacity: 1 });
    const { orderId } = await buy(event.id, {}, { pay: false });
    gateway.onVerify = async () => 'DOWN';
    const authority = await authorityOf(orderId);
    expect((await comeBack(authority)).location).toContain('payment=pending');
    expect((await orderOf(orderId)).status).toBe('VERIFYING');
    expect(await seats(event.id)).toBe(0);
    expect((await buyer.post('/orders', { eventId: event.id })).body.code).toBe('PAYMENT_CHECKING');
    expect((await buyer.del('/users/me', { password: 'correct horse' })).status).toBe(409);
    await settleGatewayOrders();
    expect((await orderOf(orderId)).status).toBe('VERIFYING');
    gateway.onVerify = async () => true;
    await settleGatewayOrders();
    expect((await orderOf(orderId)).status).toBe('PAID');
    expect((await ticketsOf(orderId))[0].status).toBe('ACTIVE');
    expect((await comeBack(authority)).location).toContain('payment=success');
  });

  it('finds the payment of a buyer who never came back', async () => {
    const event = await paidEvent();
    const { orderId } = await buy(event.id, {}, { pay: false });
    await overdue(orderId);
    await settleGatewayOrders();
    expect((await orderOf(orderId)).status).toBe('PAID');
  });

  it('refunds a late payment when the seat was sold meanwhile', async () => {
    const event = await paidEvent({ capacity: 1 });
    const late = await buy(event.id, {}, { pay: false });
    await overdue(late.orderId);
    const second = await member('second');
    await buy(event.id, {}, { client: second });
    expect((await comeBack(await authorityOf(late.orderId))).location).toContain('payment=refund');
    expect(await db.select().from(refunds)).toMatchObject([{ userId: buyer.id, amount: 100_000, reason: 'LATE_PAYMENT' }]);
    expect(await seats(event.id)).toBe(0);
  });

  it('gives up after a day and tells the admins', async () => {
    const { orderId } = await buy((await paidEvent()).id, {}, { pay: false });
    await db.update(orders).set({ status: 'VERIFYING' }).where(eq(orders.id, orderId));
    await overdue(orderId);
    gateway.onVerify = async () => 'DOWN';
    await settleGatewayOrders();
    expect((await orderOf(orderId)).status).toBe('FAILED');
    const seen = await eventually(async () => (await boss.get('/notifications')).body.data as any[], list => list.some(n => n.type === 'SYSTEM'));
    expect(seen.some(n => n.type === 'SYSTEM')).toBe(true);
  });

  it('replaces an unfinished checkout and limits how many can be open', async () => {
    gateway.onVerify = async () => false;
    const event = await paidEvent({ capacity: 2 });
    const first = await buy(event.id, { plusOne: true }, { pay: false });
    const again = await buy(event.id, {}, { pay: false });
    expect([(await orderOf(first.orderId)).status, (await orderOf(again.orderId)).status, await seats(event.id)]).toEqual(['FAILED', 'PENDING', 1]);
    for (let i = 0; i < 2; i++) await buy((await paidEvent()).id, {}, { pay: false });
    expect((await buyer.post('/orders', { eventId: (await paidEvent()).id })).status).toBe(429);
  });

  it('never asks the gateway for less than it accepts', async () => {
    await db.update(users).set({ points: 5000 }).where(eq(users.id, buyer.id));
    await olga.post('/organizer/coupons', { code: 'ALMOST', type: 'AMOUNT', value: 99_500, scope: 'ORGANIZER' });
    expect(await buy((await paidEvent({ cost: 1_500 })).id, { usePoints: true })).toMatchObject({ amount: 1_000, pointsUsed: 50 });
    expect(await buy((await paidEvent()).id, { couponCode: 'ALMOST' })).toMatchObject({ amount: 0, status: 'PAID' });
    expect((await buyer.post('/orders', { eventId: (await paidEvent({ currency: 'USD' })).id })).status).toBe(400);
  });

  it('returns the money of a ticket that was given away to whoever paid', async () => {
    const { orderId } = await buy((await paidEvent()).id);
    const friend = await member('friend_a');
    const [ticket] = await ticketsOf(orderId);
    await db.update(tickets).set({ userId: friend.id, transferredFromId: buyer.id }).where(eq(tickets.id, ticket.id));
    const list = (await friend.get(`/users/${friend.id}/tickets`)).body.data;
    expect(list[0].canCancel).toBe(true);
    expect((await friend.post(`/tickets/${ticket.id}/cancel`)).body.refund).toBe('REQUESTED');
    expect(await db.select().from(refunds)).toMatchObject([{ userId: buyer.id, amount: 100_000 }]);
  });
});
