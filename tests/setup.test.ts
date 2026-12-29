import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import dotenv from 'dotenv';
import pg from 'pg';
import { createInitialTables } from '../src/db/initialTables';
import { loadSettings, quoteSetting, settingsText } from '../src/setup/settings';
import { checkDatabase, readForm } from '../src/setup/setupServer';

const form = {
  url: 'https://example.ir/mevent/', dbName: 'a_mevent', dbUser: 'a_user', dbPassword: `p'a#s $s`,
  adminName: 'مدیر', adminUser: 'Admin_1', adminPassword: 'password-1',
};
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mevent-setup-'));

describe('settings.env', () => {
  it('reads back exactly what the setup page wrote', () => {
    const { settings } = readForm(form);
    const read = dotenv.parse(settingsText(settings));
    for (const [name, value] of Object.entries(settings)) expect(read[name], name).toBe(value);
    expect(read).toMatchObject({ APP_URL: 'https://example.ir/mevent', BASE_PATH: '/mevent', SQL_PASSWORD: form.dbPassword });
    expect(read.OTP_SECRET).toHaveLength(64);
  });

  it('refuses values that would not survive', () => {
    expect(quoteSetting('a\nb')).toBeNull();
    expect(quoteSetting(`'"\``)).toBeNull();
  });

  it('never replaces a variable of the host, and skips empty lines', () => {
    const file = path.join(dir, 'x.env');
    fs.writeFileSync(file, `\uFEFFMV_TEST_A='file'\nMV_TEST_B='file'\nMV_TEST_C=''\n`);
    process.env.MV_TEST_B = 'host';
    loadSettings([file, path.join(dir, 'missing.env')]);
    expect([process.env.MV_TEST_A, process.env.MV_TEST_B, process.env.MV_TEST_C]).toEqual(['file', 'host', undefined]);
  });
});

describe('the setup form', () => {
  it.each([
    ['url', { url: 'http://example.ir' }], ['url', { url: 'example' }], ['dbName', { dbName: ' ' }], ['dbPassword', { dbPassword: '' }],
    ['adminUser', { adminUser: 'مدیر' }], ['adminPassword', { adminPassword: 'short' }],
    ['smsKey', { sms: 'kavenegar' }], ['merchant', { merchant: '123' }],
  ])('names the field that is wrong: %s', (field, change) => {
    expect(() => readForm({ ...form, ...change })).toThrow(expect.objectContaining({ field }));
  });
});

// Like a user made by cPanel on PostgreSQL 15 or newer: every right on the database, none on "public".
describe('a new database', () => {
  const name = `mevent_setup_${process.env.VITEST_POOL_ID || 1}`;
  const host = process.env.SQL_HOST || 'localhost';
  const port = process.env.PGPORT || '5432';
  const login = { SQL_HOST: host, PGPORT: port, SQL_USER: name, SQL_PASSWORD: 'setup-1', SQL_DB_NAME: name };
  const main = new pg.Client({ host, user: process.env.SQL_USER || 'postgres', password: process.env.SQL_PASSWORD || 'postgres', database: 'postgres' });
  const clean = async () => { await main.query(`DROP DATABASE IF EXISTS ${name}`); await main.query(`DROP ROLE IF EXISTS ${name}`); };

  beforeAll(async () => {
    await main.connect();
    await clean();
    await main.query(`CREATE ROLE ${name} LOGIN PASSWORD 'setup-1'`);
    await main.query(`CREATE DATABASE ${name}`);
    await main.query(`GRANT ALL ON DATABASE ${name} TO ${name}`);
  });
  afterAll(async () => { await clean(); await main.end(); });

  it('gets its tables once, also when two copies start together', async () => {
    await checkDatabase(login);
    const file = path.join(dir, 'tables.sql');
    fs.writeFileSync(file, 'CREATE TABLE users (id INTEGER);\nCREATE TABLE events (id INTEGER);');
    const pool = new pg.Pool({ host, port: Number(port), user: name, password: 'setup-1', database: name });
    try {
      await Promise.all([1, 2, 3, 4].map(() => createInitialTables(pool, file)));
      expect((await pool.query("SELECT to_regclass('events') AS t")).rows[0].t).toBe('events');
    } finally {
      await pool.end();
    }
    await checkDatabase(login); // tables of this program are welcome
  });

  it('is refused when it belongs to another program', async () => {
    const own = new pg.Client({ host, port: Number(port), user: name, password: 'setup-1', database: name });
    await own.connect();
    await own.query('DROP TABLE users');
    await own.end();
    await expect(checkDatabase(login)).rejects.toMatchObject({ field: 'dbName' });
  });
});
