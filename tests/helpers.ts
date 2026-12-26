import type { AddressInfo } from 'net';
import type { Server } from 'http';
import { eq, sql } from 'drizzle-orm';
import { expect } from 'vitest';
import { createApp } from '../src/server/app.ts';
import { createPool, db, dbReady } from '../src/db/index.ts';
import { events, users } from '../src/db/schema.ts';
import { clearCache } from '../src/lib/sharedStore.ts';

export { db };
export const DAY = 86400_000;
export const PASSWORD = 'correct horse';

let server: Server;
let base = '';

export async function startApp() {
  if (!process.env.SQL_DB_NAME?.startsWith('mevent_test_')) throw new Error('Refusing to run against a non-test database');
  await dbReady;
  server = createApp().listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

export async function stopApp() {
  await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
  await createPool().end();
}

/** Waits for what the previous test started and did not wait for (a notice, a counter): it would block or outlive the emptying. */
async function settled() {
  for (let quiet = 0, i = 0; quiet < 2 && i < 200; i++) {
    const { rows } = await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM pg_stat_activity
      WHERE datname = current_database() AND pid <> pg_backend_pid() AND state <> 'idle'`);
    quiet = Number(rows[0].n) === 0 ? quiet + 1 : 0;
    await new Promise(resolve => setTimeout(resolve, 5));
  }
}

export async function emptyDatabase() {
  await settled();
  const { rows } = await db.execute<{ t: string }>(sql`SELECT string_agg(quote_ident(tablename), ', ') AS t FROM pg_tables WHERE schemaname = 'public'`);
  await db.execute(sql.raw(`TRUNCATE ${rows[0].t} RESTART IDENTITY CASCADE`));
  await clearCache();
}

export interface Answer { status: number; body: any; location: string | null }

/** One browser: keeps its session cookie between calls. */
export class Client {
  cookie = '';
  id = 0;

  async call(method: string, path: string, body?: unknown): Promise<Answer> {
    const form = body instanceof FormData;
    const res = await fetch(`${base}/api${path}`, {
      method,
      redirect: 'manual',
      headers: { ...(this.cookie ? { cookie: this.cookie } : {}), ...(body && !form ? { 'content-type': 'application/json' } : {}) },
      body: form ? body as FormData : body ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set?.startsWith('mevent_session=')) this.cookie = set.split(';')[0];
    return { status: res.status, body: await res.json().catch(() => null), location: res.headers.get('location') };
  }
  get = (path: string) => this.call('GET', path);
  post = (path: string, body: unknown = {}) => this.call('POST', path, body);
  put = (path: string, body: unknown = {}) => this.call('PUT', path, body);
  del = (path: string, body?: unknown) => this.call('DELETE', path, body);
}

export const file = async (path: string) => Buffer.from(await (await fetch(base + path)).arrayBuffer());

/** Signs up with a username. */
export async function member(username: string, role?: 'ORGANIZER' | 'ADMIN', over: Partial<typeof users.$inferInsert> = {}): Promise<Client> {
  const client = new Client();
  const res = await client.post('/auth/register', { method: 'username', identifier: username, name: username, password: PASSWORD });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  client.id = res.body.data.id;
  if (role || Object.keys(over).length) await db.update(users).set({ ...(role ? { role } : {}), ...over }).where(eq(users.id, client.id));
  return client;
}

/** Asks for an SMS code and enters it. */
export async function smsSignIn(phone: string, extra: object = {}, client = new Client()) {
  const sent = await client.post('/auth/otp/request', { phone });
  expect(sent.status, JSON.stringify(sent.body)).toBe(200);
  const res = await client.post('/auth/otp/verify', { phone, code: sent.body.devCode, ...extra });
  client.id = res.body?.data?.id ?? 0;
  return { client, res };
}

export async function newEvent(organizerId: number, over: Partial<typeof events.$inferInsert> = {}) {
  const [event] = await db.insert(events).values({ title: 'کنسرت', organizerId, startTime: new Date(Date.now() + 5 * DAY), capacity: 10, cost: 0, ...over }).returning();
  return event;
}

export const points = async (id: number) => (await db.select({ p: users.points }).from(users).where(eq(users.id, id)))[0].p;

/** Waits for work the server finishes after answering (audit log, waiting list). */
export async function eventually<T>(read: () => Promise<T>, check: (value: T) => boolean): Promise<T> {
  for (let i = 0; ; i++) {
    const value = await read();
    if (check(value) || i >= 60) return value;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
}
