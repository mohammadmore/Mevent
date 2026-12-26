import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { credentials, events, friendships, hubMembers, hubs, interactions, orders, refunds, tickets, users } from '../src/db/schema.ts';
import { Client, DAY, PASSWORD, db, emptyDatabase, eventually, member, newEvent, points, smsSignIn, startApp, stopApp } from './helpers.ts';

beforeAll(startApp);
beforeEach(emptyDatabase);
afterAll(stopApp);

const PHONE = '09121234567';
const register = (method: string, identifier: string, over: object = {}) =>
  new Client().post('/auth/register', { method, identifier, name: 'سارا', password: PASSWORD, ...over });

describe('three ways to sign up', () => {
  it('makes an account with an e-mail, a username, or an SMS code', async () => {
    const mail = await register('email', ' Sara@Example.com ');
    expect(mail.status).toBe(201);
    expect(mail.body.data).toMatchObject({ email: 'sara@example.com', phone: null, role: 'USER' });
    const name = await register('username', 'Sara_1990');
    expect(name.status).toBe(201);
    expect(name.body.data).toMatchObject({ email: null, phone: null });
    const { res } = await smsSignIn(PHONE);
    expect(res.body).toMatchObject({ created: true, data: { phone: '+989121234567' } });
  });

  it('never sends password data to the browser', async () => {
    const res = await register('username', 'sara');
    expect(JSON.stringify(res.body.data)).not.toMatch(/hash|password/i);
  });

  it.each([
    ['email', 'not-an-email', {}], ['email', '09121234567', {}], ['username', 'ab', {}], ['username', '1abc', {}], ['username', 'سارا', {}],
    ['username', 'a@b.com', {}], ['phone', PHONE, {}], ['nothing', 'sara', {}], ['username', 'sara', { password: 'short' }],
    ['username', 'sara', { password: 12345678 }], ['username', 'sara', { name: ' ' }],
  ])('refuses %s "%s" %o', async (method, identifier, over) => {
    expect((await register(method, identifier, over)).status).toBe(400);
  });

  it('gives a name to one account only, also when asked twice at once', async () => {
    const answers = await Promise.all([register('username', 'sara'), register('username', 'SARA')]);
    expect(answers.map(a => a.status).sort()).toEqual([201, 409]);
    expect(await db.select().from(users)).toHaveLength(1);
  });
});

describe('limiting the ways to sign up', () => {
  const allow = async (methods: unknown) => {
    const boss = await member(`boss${Math.random().toString(36).slice(2, 8)}`, 'ADMIN');
    return boss.put('/admin/settings', { key: 'signup_methods', value: methods });
  };
  const offered = async () => (await new Client().get('/auth/config')).body.data.signupMethods;

  it('opens all three until an admin chooses', async () => {
    expect(await offered()).toEqual(['phone', 'email', 'username']);
  });

  it.each([[['phone']], [['email']], [['username']], [['phone', 'email']], [['phone', 'username']], [['email', 'username']], [['phone', 'email', 'username']]])(
    'allows exactly %j', async (methods) => {
      expect((await allow(methods)).status).toBe(200);
      expect(await offered()).toEqual(methods);
      expect((await register('email', 'new@example.com')).status).toBe(methods.includes('email') ? 201 : 403);
      expect((await register('username', 'newcomer')).status).toBe(methods.includes('username') ? 201 : 403);
      expect((await smsSignIn(PHONE)).res.status).toBe(methods.includes('phone') ? 200 : 403);
    });

  it('needs at least one known method, and an admin', async () => {
    for (const bad of [[], ['google'], 'email', null, { 0: 'email' }]) expect((await allow(bad)).status).toBe(400);
    const plain = await member('plain');
    expect((await plain.put('/admin/settings', { key: 'signup_methods', value: ['email'] })).status).toBe(403);
    expect(await offered()).toHaveLength(3);
  });

  it('keeps letting existing accounts in', async () => {
    await register('username', 'sara');
    const first = await smsSignIn(PHONE);
    await db.execute('DELETE FROM otp_codes');
    await allow(['email']);
    expect((await new Client().post('/auth/login', { identifier: 'sara', password: PASSWORD })).status).toBe(200);
    expect((await smsSignIn(PHONE)).client.id).toBe(first.client.id);
  });
});

describe('passwords', () => {
  it('signs in and out', async () => {
    await register('email', 'sara@example.com');
    const c = new Client();
    expect((await c.post('/auth/login', { identifier: 'SARA@example.com', password: PASSWORD })).status).toBe(200);
    expect((await c.get('/auth/me')).body).toMatchObject({ data: { name: 'سارا' }, signIn: { method: 'email', identifier: 'sara@example.com' } });
    await c.post('/auth/logout');
    expect((await c.get('/auth/me')).body.data).toBeNull();
  });

  it('says the same for a wrong password and an unknown account', async () => {
    await register('username', 'sara');
    const wrong = await new Client().post('/auth/login', { identifier: 'sara', password: 'nope nope' });
    const unknown = await new Client().post('/auth/login', { identifier: 'nobody', password: 'nope nope' });
    expect([wrong.status, unknown.status]).toEqual([401, 401]);
    expect(wrong.body).toEqual(unknown.body);
  });

  it('locks an account after ten wrong guesses, even for the right password', async () => {
    await register('username', 'sara');
    for (let i = 0; i < 10; i++) await new Client().post('/auth/login', { identifier: 'sara', password: 'wrong' });
    expect((await new Client().post('/auth/login', { identifier: 'sara', password: PASSWORD })).status).toBe(429);
  });

  it('replaces a forgotten password with the recovery code, once', async () => {
    const old = new Client();
    const { recoveryCode } = (await old.post('/auth/register', { method: 'username', identifier: 'sara', name: 's', password: PASSWORD })).body;
    const reset = (code: string) => new Client().post('/auth/reset', { identifier: 'sara', recoveryCode: code, password: 'brand new one' });
    expect((await reset('AAAAA-AAAAA-AAAAA-AAAAA')).status).toBe(400);
    const done = await reset(recoveryCode.toLowerCase());
    expect(done.status).toBe(200);
    expect(done.body.recoveryCode).not.toBe(recoveryCode);
    expect((await reset(recoveryCode)).status).toBe(400);
    expect((await old.get('/auth/me')).body.data).toBeNull(); // every device is signed out
    expect((await new Client().post('/auth/login', { identifier: 'sara', password: 'brand new one' })).status).toBe(200);
  });

  it('changes the password with the current one and signs other devices out', async () => {
    const here = await member('sara');
    const other = new Client();
    await other.post('/auth/login', { identifier: 'sara', password: PASSWORD });
    expect((await here.put('/auth/password', { currentPassword: 'wrong', password: 'brand new one' })).status).toBe(400);
    expect((await here.put('/auth/password', { currentPassword: PASSWORD, password: 'brand new one' })).status).toBe(200);
    expect((await here.get('/auth/me')).body.data).not.toBeNull();
    expect((await other.get('/auth/me')).body.data).toBeNull();
  });
});

describe('invite rewards need a verified phone number', () => {
  const link = async (c: Client, phone: string) => {
    const sent = await c.post('/auth/otp/request', { phone, purpose: 'LINK' });
    return c.post('/auth/phone/link', { phone, code: sent.body.devCode });
  };

  it('pays nothing for accounts anyone can make, and pays once a phone is linked', async () => {
    const inviter = await member('inviter');
    const { inviteCode } = (await inviter.get('/auth/me')).body.data;
    const friend = new Client();
    const res = await friend.post('/auth/register', { method: 'username', identifier: 'friend', name: 'f', password: PASSWORD, inviteCode });
    expect(res.body.data).toMatchObject({ points: 0, referredById: inviter.id });
    expect(await points(inviter.id)).toBe(0);
    expect(await db.select().from(friendships)).toHaveLength(1);
    expect((await link(friend, PHONE)).body.data.points).toBe(50);
    expect(await points(inviter.id)).toBe(100);
    await link(friend, '09120000000');
    expect(await points(inviter.id)).toBe(100);
  });

  it('pays a phone sign-up at once, but not again after deleting the account', async () => {
    const inviter = await member('inviter');
    const { inviteCode } = (await inviter.get('/auth/me')).body.data;
    const { client } = await smsSignIn(PHONE, { inviteCode });
    expect(await points(client.id)).toBe(50);
    expect((await client.del('/users/me')).status).toBe(200);
    const again = await smsSignIn(PHONE, { inviteCode });
    expect(again.res.body).toMatchObject({ created: true, data: { points: 0 } });
    expect(await points(inviter.id)).toBe(100);
  });
});

describe('admin: people', () => {
  it('blocks and unblocks an account', async () => {
    const boss = await member('boss', 'ADMIN');
    const { client } = await smsSignIn(PHONE);
    await db.execute('DELETE FROM otp_codes');
    expect((await boss.put(`/admin/users/${client.id}/block`, { blocked: true })).status).toBe(200);
    expect((await client.get('/auth/me')).body.data).toBeNull();
    const refused = await smsSignIn(PHONE);
    expect([refused.res.status, refused.res.body.code]).toEqual([403, 'BLOCKED']);
    expect((await refused.client.get('/auth/me')).body.data).toBeNull();
    await boss.put(`/admin/users/${client.id}/block`, { blocked: false });
    await db.execute('DELETE FROM otp_codes');
    expect((await smsSignIn(PHONE)).res.status).toBe(200);
  });

  it('refuses a blocked password account with the right password and with the recovery code', async () => {
    const boss = await member('boss', 'ADMIN');
    const { data, recoveryCode } = (await register('username', 'sara')).body;
    await boss.put(`/admin/users/${data.id}/block`, { blocked: true });
    expect((await new Client().post('/auth/login', { identifier: 'sara', password: PASSWORD })).status).toBe(403);
    expect((await new Client().post('/auth/reset', { identifier: 'sara', recoveryCode, password: 'brand new one' })).status).toBe(403);
  });

  it('does not let admins block or demote themselves, nor others do any of it', async () => {
    const boss = await member('boss', 'ADMIN');
    const plain = await member('plain');
    expect((await boss.put(`/admin/users/${boss.id}/block`, { blocked: true })).status).toBe(400);
    expect((await boss.put(`/admin/users/${boss.id}/role`, { role: 'USER' })).status).toBe(400);
    for (const c of [plain, new Client()]) {
      const want = c === plain ? 403 : 401;
      expect((await c.put(`/admin/users/${boss.id}/block`, { blocked: true })).status).toBe(want);
      expect((await c.post(`/admin/users/${boss.id}/recovery-code`)).status).toBe(want);
      expect((await c.get('/admin/users')).status).toBe(want);
      expect((await c.get('/admin/audit')).status).toBe(want);
    }
  });

  it('searches by name, contact details and id, and pages through everyone', async () => {
    const boss = await member('boss', 'ADMIN');
    await register('email', 'sara@example.com');
    await smsSignIn(PHONE);
    const find = async (q: string) => (await boss.get(`/admin/users?q=${encodeURIComponent(q)}`)).body.data.map((u: any) => u.id);
    expect(await find('سارا')).toEqual([2]);
    expect(await find('SARA@')).toEqual([2]);
    expect(await find('0912123')).toEqual([3]);
    expect(await find('۰۹۱۲۱۲۳')).toEqual([3]);
    expect(await find('1')).toContain(1);
    expect(await find('%')).toEqual([]);
    await db.insert(users).values(Array.from({ length: 60 }, (_, i) => ({ uid: `x${i}`, name: `کاربر ${i}` })));
    const [one, two] = await Promise.all([boss.get('/admin/users'), boss.get('/admin/users?page=2')]);
    expect([one.body.total, one.body.data.length, two.body.data.length]).toEqual([63, 50, 13]);
    expect(JSON.stringify(one.body)).not.toMatch(/kycData|hash/i);
  });

  it('makes a recovery code for someone who lost theirs', async () => {
    const boss = await member('boss', 'ADMIN');
    const sara = await member('sara');
    const { recoveryCode } = (await boss.post(`/admin/users/${sara.id}/recovery-code`)).body.data;
    expect((await new Client().post('/auth/reset', { identifier: 'sara', recoveryCode, password: 'brand new one' })).status).toBe(200);
    const { client } = await smsSignIn(PHONE);
    expect((await boss.post(`/admin/users/${client.id}/recovery-code`)).status).toBe(404);
  });

  it('writes what admins change to the audit log, without secrets', async () => {
    const boss = await member('boss', 'ADMIN');
    const sara = await member('sara');
    await boss.put(`/admin/users/${sara.id}/role`, { role: 'ORGANIZER' });
    await boss.put(`/admin/users/${sara.id}/role`, { role: 'NONSENSE' }); // refused: not logged
    await boss.post(`/admin/users/${sara.id}/recovery-code`);
    await boss.put('/admin/settings', { key: 'signup_methods', value: ['email'] });
    const { data } = (await eventually(() => boss.get('/admin/audit'), a => a.body.data.length >= 3)).body;
    const seen = Object.fromEntries(data.map((e: any) => [e.action, e]));
    expect(data).toHaveLength(3);
    expect(seen['PUT users/:id/role']).toMatchObject({ actorName: 'boss', target: String(sara.id), details: { role: 'ORGANIZER' } });
    expect(seen['PUT settings'].details).toEqual({ key: 'signup_methods', value: ['email'] });
    expect(seen['POST users/:id/recovery-code'].details).toBeNull();
  });
});

describe('deleting an account', () => {
  it('needs the password, then removes personal data and frees the sign-in name', async () => {
    const boss = await member('boss', 'ADMIN');
    const olga = await member('olga', 'ORGANIZER');
    const sara = await member('sara', 'ORGANIZER', { bio: 'خصوصی', phone: '+989121234567' });
    const event = await newEvent(olga.id, { capacity: 1, coOrganizerIds: [sara.id] });
    await db.insert(interactions).values({ userId: sara.id, eventId: event.id, type: 'RSVP' });
    const [hub] = await db.insert(hubs).values({ name: 'اکیپ', ownerId: olga.id, type: 'VENUE', followersCount: 1 }).returning();
    await db.insert(hubMembers).values({ hubId: hub.id, userId: sara.id });

    expect((await sara.del('/users/me')).body.code).toBe('PASSWORD_REQUIRED');
    expect((await sara.del('/users/me', { password: PASSWORD })).status).toBe(200);

    const [row] = await db.select().from(users).where(eq(users.id, sara.id));
    expect(row).toMatchObject({ name: 'کاربر حذف‌شده', email: null, phone: null, bio: null, role: 'USER', inviteCode: null, kycData: null });
    expect(await db.select().from(credentials).where(eq(credentials.userId, sara.id))).toHaveLength(0);
    expect(await db.select().from(interactions)).toHaveLength(0);
    expect((await db.select().from(hubs))[0].followersCount).toBe(0);
    expect((await db.select().from(events))[0].coOrganizerIds).toEqual([]);
    expect((await sara.get('/auth/me')).body.data).toBeNull();
    expect((await boss.get('/admin/users?q=' + encodeURIComponent('حذف'))).body.total).toBe(0);
    expect((await register('username', 'sara')).status).toBe(201);
  });

  it('waits while money or people depend on the account', async () => {
    const refused = async (c: Client) => expect((await c.del('/users/me', { password: PASSWORD })).status).toBe(409);
    const boss = await member('boss', 'ADMIN');
    await refused(boss); // the only admin

    const olga = await member('olga', 'ORGANIZER');
    const event = await newEvent(olga.id, { cost: 1000 });
    await refused(olga); // an event still to come

    const buyer = await member('buyer');
    const [order] = await db.insert(orders).values({ userId: buyer.id, eventId: event.id, subtotal: 1000, amount: 1000, status: 'PAID', paidAt: new Date() }).returning();
    const [ticket] = await db.insert(tickets).values({ userId: buyer.id, eventId: event.id, orderId: order.id, amount: 1000, status: 'ACTIVE' }).returning();
    await refused(buyer); // a valid ticket

    await db.update(tickets).set({ status: 'CANCELLED' }).where(eq(tickets.id, ticket.id));
    const [refund] = await db.insert(refunds).values({ orderId: order.id, userId: buyer.id, eventId: event.id, amount: 1000, reason: 'USER_CANCEL' }).returning();
    await refused(buyer); // money on its way back

    await db.update(refunds).set({ status: 'PAID' }).where(eq(refunds.id, refund.id));
    expect((await buyer.del('/users/me', { password: PASSWORD })).status).toBe(200);
    expect(await db.select().from(orders)).toHaveLength(1); // the payment record stays

    await db.update(events).set({ startTime: new Date(Date.now() - DAY) }).where(eq(events.id, event.id));
    await refused(olga); // sold tickets: needs the support team
  });
});
