import crypto from 'crypto';
import fs from 'fs';
import http, { type IncomingMessage, type ServerResponse } from 'http';
import path from 'path';
import pg from 'pg';
import webpush from 'web-push';
import { MIN_PASSWORD, normalizeUsername } from '../lib/identifiers';
import { SETTINGS_FILE, loadSettings, quoteSetting, settingsText } from './settings';
import { setupPage } from './setupPage';

// The setup page of a new site: it asks for the database and the first admin, writes settings.env,
// creates the tables and then turns into the site itself, without a restart.
//
// Until then anybody could open the address, so it only accepts a code that is written to a file
// next to the program, where only the owner of the host can read it.

export const CODE_FILE = path.join(process.cwd(), 'setup-code.txt');

function setupCode(): string {
  const read = () => fs.readFileSync(CODE_FILE, 'utf8').trim();
  try {
    const letters = 'abcdefghjkmnpqrstuvwxyz23456789';
    const code = Array.from({ length: 12 }, () => letters[crypto.randomInt(letters.length)]).join('');
    // "wx": when the host starts several copies of the program, all use the code of the first.
    fs.writeFileSync(CODE_FILE, `${code}\n`, { mode: 0o600, flag: 'wx' });
  } catch (err: any) {
    if (err?.code !== 'EEXIST') throw err;
  }
  return read();
}

class SetupError extends Error {
  constructor(public field: string, message: string) { super(message); }
}

type Input = Record<string, string>;

/** Checks the form and returns the settings to store. */
export function readForm(input: Input) {
  const get = (k: string) => (typeof input[k] === 'string' ? input[k].trim() : '');
  let url: URL;
  try { url = new URL(get('url')); } catch { throw new SetupError('url', 'آدرس سایت درست نیست. مثال: https://example.ir'); }
  const local = ['localhost', '127.0.0.1'].includes(url.hostname);
  if (url.protocol !== 'https:' && !local) {
    throw new SetupError('url', 'آدرس باید با https شروع شود. اول در سی‌پنل SSL را فعال کنید، بعد همین صفحه را با https باز کنید؛ بدون آن ورود به سایت کار نمی‌کند.');
  }
  const base = url.pathname.replace(/\/+$/, '');
  if (base && !/^(\/[A-Za-z0-9._~-]+)+$/.test(base)) throw new SetupError('url', 'مسیر آدرس فقط می‌تواند حرف انگلیسی، عدد و خط تیره داشته باشد.');
  if (!get('dbName')) throw new SetupError('dbName', 'نام پایگاه داده را بنویسید.');
  if (!get('dbUser')) throw new SetupError('dbUser', 'نام کاربر پایگاه داده را بنویسید.');
  const dbPassword = typeof input.dbPassword === 'string' ? input.dbPassword : '';
  if (!dbPassword) throw new SetupError('dbPassword', 'رمز پایگاه داده را بنویسید.');
  const port = get('dbPort') || '5432';
  if (!/^\d{2,5}$/.test(port)) throw new SetupError('dbPort', 'پورت باید عدد باشد؛ معمولاً ۵۴۳۲.');

  const name = get('adminName').slice(0, 100);
  if (!name) throw new SetupError('adminName', 'نام مدیر را بنویسید.');
  const username = normalizeUsername(get('adminUser'));
  if (!username) throw new SetupError('adminUser', 'نام کاربری باید ۳ تا ۳۰ نویسه باشد، با حرف انگلیسی شروع شود و فقط حرف انگلیسی، عدد و _ داشته باشد.');
  const password = typeof input.adminPassword === 'string' ? input.adminPassword : '';
  if (password.length < MIN_PASSWORD || password.length > 200) throw new SetupError('adminPassword', `رمز مدیر باید دست‌کم ${MIN_PASSWORD.toLocaleString('fa-IR')} نویسه باشد.`);

  const sms = get('sms');
  if (sms && sms !== 'kavenegar' && sms !== 'smsir') throw new SetupError('sms', 'سرویس پیامک نامعتبر است.');
  if (sms && !get('smsKey')) throw new SetupError('smsKey', 'کلید API سرویس پیامک را بنویسید، یا «فعلاً بدون پیامک» را انتخاب کنید.');
  if (sms && !get('smsTemplate')) throw new SetupError('smsTemplate', 'نام یا شماره‌ی الگوی کد ورود را بنویسید.');
  const merchant = get('merchant');
  if (merchant && !/^[0-9a-f-]{36}$/i.test(merchant)) throw new SetupError('merchant', 'کد پذیرنده‌ی زرین‌پال ۳۶ نویسه است، مثل xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx.');

  const vapid = webpush.generateVAPIDKeys();
  const settings: Record<string, string> = {
    APP_URL: url.origin + base,
    BASE_PATH: base,
    SQL_HOST: get('dbHost') || 'localhost',
    PGPORT: port,
    SQL_DB_NAME: get('dbName'),
    SQL_USER: get('dbUser'),
    SQL_PASSWORD: dbPassword,
    OTP_SECRET: crypto.randomBytes(32).toString('hex'),
    VAPID_PUBLIC_KEY: vapid.publicKey,
    VAPID_PRIVATE_KEY: vapid.privateKey,
    VAPID_SUBJECT: url.origin.startsWith('https:') ? url.origin : 'mailto:admin@example.com',
    SMS_PROVIDER: sms,
    ...(sms === 'kavenegar' && { KAVENEGAR_API_KEY: get('smsKey'), KAVENEGAR_OTP_TEMPLATE: get('smsTemplate') }),
    ...(sms === 'smsir' && { SMSIR_API_KEY: get('smsKey'), SMSIR_OTP_TEMPLATE_ID: get('smsTemplate') }),
    ZARINPAL_MERCHANT_ID: merchant,
  };
  if (Object.values(settings).some(v => quoteSetting(v) === null)) {
    throw new SetupError('dbPassword', 'یکی از مقدارها نشانه‌هایی دارد که قابل ذخیره نیست. رمز پایگاه داده را با حرف و عدد انگلیسی بسازید.');
  }
  return { settings, admin: { name, username, password } };
}

/** Connects with the given settings and makes sure that tables can be created there. */
export async function checkDatabase(s: Record<string, string>) {
  const client = new pg.Client({ host: s.SQL_HOST, port: Number(s.PGPORT), user: s.SQL_USER, password: s.SQL_PASSWORD, database: s.SQL_DB_NAME, connectionTimeoutMillis: 8000 });
  client.on('error', () => {});
  try {
    await client.connect();
  } catch (err: any) {
    const code = err?.code;
    if (code === '28P01' || code === '28000') throw new SetupError('dbPassword', 'نام کاربر یا رمز پایگاه داده درست نیست. نام را کامل (با پیشوند سی‌پنل) وارد کنید؛ اگر رمز را مطمئن نیستید، در سی‌پنل یک رمز تازه برایش بگذارید.');
    if (code === '3D000') throw new SetupError('dbName', 'پایگاه داده‌ای با این نام پیدا نشد. نام کامل را (با پیشوند سی‌پنل) وارد کنید.');
    if (code === '42501') throw new SetupError('dbUser', 'این کاربر به پایگاه داده دسترسی ندارد. در سی‌پنل، بخش «Add User to Database» را انجام دهید.');
    throw new SetupError('dbHost', `اتصال به PostgreSQL برقرار نشد (${code || err?.message || 'خطای نامشخص'}). مطمئن شوید هاست PostgreSQL دارد (نه فقط MySQL) و آدرس و پورت را از پشتیبانی هاست بپرسید.`);
  }
  try {
    if ((await client.query("SELECT to_regclass('users') IS NOT NULL AND to_regclass('events') IS NOT NULL AS yes")).rows[0].yes) return;
    const { rows } = await client.query('SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = current_schema()');
    if (rows[0].n) throw new SetupError('dbName', 'این پایگاه داده خالی نیست و مال برنامه‌ی دیگری است. یک پایگاه داده‌ی تازه بسازید.');
    const { rows: [may] } = await client.query("SELECT has_schema_privilege(current_schema(), 'CREATE') AS yes");
    // PostgreSQL 15 and newer let only the owner use "public", and on cPanel that is another user.
    // A schema with the user's own name comes first in the default search path, so nothing else changes.
    if (!may.yes) await client.query('CREATE SCHEMA IF NOT EXISTS AUTHORIZATION CURRENT_USER');
  } catch (err: any) {
    if (err instanceof SetupError) throw err;
    throw new SetupError('dbUser', 'این کاربر اجازه‌ی ساخت جدول ندارد. از پشتیبانی هاست بخواهید این کاربر را مالک (OWNER) همین پایگاه داده و طرح public آن کند.');
  } finally {
    await client.end().catch(() => {});
  }
}

function readBody(req: IncomingMessage): Promise<Input> {
  return new Promise((resolve, reject) => {
    let text = '';
    req.setEncoding('utf8');
    req.on('data', d => { text += d; if (text.length > 20_000) { reject(new Error('too long')); req.destroy(); } });
    req.on('end', () => { try { const v = JSON.parse(text); resolve(v && typeof v === 'object' ? v : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

export function startSetup() {
  const code = setupCode();
  const same = (given: unknown) => {
    const hash = (v: string) => crypto.createHash('sha256').update(v).digest();
    return typeof given === 'string' && crypto.timingSafeEqual(hash(given.trim().toLowerCase()), hash(code));
  };
  let running: Promise<void> | null = null;
  /** Turns this server into the site, once. */
  const startSite = () => (running ??= import('../server/start').then(m => m.startServer(server)));
  let busy = false;

  const send = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(JSON.stringify(body));
  };

  async function install(req: IncomingMessage, res: ServerResponse) {
    const input = await readBody(req).catch(() => null);
    if (!input) return send(res, 400, { error: 'فرم درست فرستاده نشد. صفحه را تازه کنید.' });
    if (!same(input.code)) {
      await new Promise(resolve => setTimeout(resolve, 1000));
      return send(res, 403, { field: 'code', error: 'کد نصب درست نیست. آن را از فایل setup-code.txt در پوشه‌ی برنامه کپی کنید.' });
    }
    if (busy) return send(res, 409, { error: 'نصب در حال انجام است؛ چند لحظه صبر کنید.' });
    busy = true;
    try {
      const { settings, admin } = readForm(input);
      await checkDatabase(settings);
      const text = settingsText(settings);
      Object.assign(process.env, settings);
      let recoveryCode: string | null;
      try {
        await startSite();
        recoveryCode = await (await import('../server/firstAdmin')).createFirstAdmin(admin);
        fs.writeFileSync(SETTINGS_FILE, text, { mode: 0o600 });
        fs.rmSync(CODE_FILE, { force: true });
      } catch (err) {
        // The site has been loaded with these settings and cannot be loaded twice: answer, then
        // stop, and the host starts the setup page again.
        console.error('Setup failed:', err);
        res.on('finish', () => setTimeout(() => process.exit(1), 200));
        return send(res, 500, { error: `نصب کامل نشد: ${(err as Error)?.message || err}. نیم دقیقه بعد دوباره امتحان کنید.` });
      }
      send(res, 200, { url: `${settings.APP_URL}/`, username: admin.username, recoveryCode });
    } catch (err) {
      if (!(err instanceof SetupError)) throw err;
      send(res, 400, { field: err.field, error: err.message });
    } finally {
      busy = false;
    }
  }

  const server = http.createServer((req, res) => {
    void (async () => {
      // Another copy of the program finished the setup: this one becomes the site as well.
      if (!busy && fs.existsSync(SETTINGS_FILE)) {
        loadSettings();
        await startSite();
        server.emit('request', req, res);
        return;
      }
      if (req.method === 'POST') return install(req, res);
      if (/\/api\//.test(req.url || '')) return send(res, 503, { error: 'سایت هنوز نصب نشده است.' });
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex',
        'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
      }).end(setupPage());
    })().catch((err) => {
      console.error('Setup page error:', err);
      if (!res.headersSent) send(res, 500, { error: 'مشکلی پیش آمد. فایل لاگ برنامه را ببینید.' });
      if (running) setTimeout(() => process.exit(1), 200);
    });
  });
  const port = parseInt(process.env.PORT || '3000', 10);
  server.on('error', (err) => { console.error('The server could not start:', err.message); process.exit(1); });
  server.listen(port, '0.0.0.0', () => console.log(`Setup page on port ${port}. The setup code is in ${CODE_FILE}`));
}
