import { Express, Request, Response } from 'express';
import crypto from 'crypto';
import { and, desc, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { otpCodes, users } from '../../db/schema.ts';
import { AuthRequest, requireAuth, notSignedIn } from '../../middleware/auth.ts';
import { asyncRoute, createRateLimiter } from '../infra.ts';
import { normalizeIranMobile, maskMobile, toLatinDigits } from '../../lib/phone.ts';
import { sendVerificationCode, smsProvider, SmsError } from '../../lib/sms.ts';
import { createSession, destroySession, destroyAllSessions } from '../session.ts';
import { announceInviteReward, createUserWithInvite, grantInviteReward, selfView } from '../accounts.ts';
import { OTP_SECRET, phoneLoginEnabled, signupMethods } from '../signup.ts';
import { checkOwnPassword, signInMethod } from '../credentials.ts';
import { notify } from '../../lib/notifications.ts';

// Phone number + SMS code sign-in.
//
// Abuse controls: one code per number per minute, at most 5 codes per number per hour for
// one address (10 in all),
// a per-IP limit on requests and verifications, 5 wrong guesses per code, codes valid for
// 2 minutes, and only an HMAC of the code is stored.

const CODE_LENGTH = 6;
const CODE_TTL_MS = 2 * 60_000;
const RESEND_COOLDOWN_MS = 60_000;
const MAX_CODES_PER_HOUR = 5;
const MAX_CODES_PER_HOUR_ALL = 10;
const MAX_ATTEMPTS = 5;

/** Identifies a phone number for the invite reward without storing the number itself. */
const rewardKey = (phone: string) => crypto.createHmac('sha256', OTP_SECRET).update(`invite:${phone}`).digest('hex');

/** Opens a session, unless an admin blocked the account. Sends the refusal itself. */
export async function signIn(req: Request, res: Response, user: typeof users.$inferSelect): Promise<string | null> {
  if (user.blockedAt) {
    res.status(403).json({ error: 'این حساب مسدود شده است. برای پیگیری با پشتیبانی تماس بگیرید.', code: 'BLOCKED' });
    return null;
  }
  return createSession(req, res, user.id);
}

const otpRequestLimiter = createRateLimiter('otp-request', 10, 10 * 60_000);
const otpVerifyLimiter = createRateLimiter('otp-verify', 30, 10 * 60_000);

/** LINK proves a new number; CHANGE proves the number the account has now, before it is replaced. */
type Purpose = 'LOGIN' | 'LINK' | 'CHANGE';

function hashCode(purpose: Purpose, phone: string, code: string) {
  return crypto.createHmac('sha256', OTP_SECRET).update(`${purpose}:${phone}:${code}`).digest('hex');
}

function sameHash(a: string, b: string) {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/** Checks a submitted code; on success the code is consumed so it can never be reused. */
async function consumeCode(purpose: Purpose, phone: string, code: string): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const [row] = await db.select().from(otpCodes)
    .where(and(eq(otpCodes.phone, phone), eq(otpCodes.purpose, purpose), isNull(otpCodes.consumedAt), gt(otpCodes.expiresAt, new Date())))
    .orderBy(desc(otpCodes.createdAt)).limit(1);
  if (!row) return { ok: false, status: 400, error: 'کد منقضی شده است. لطفاً کد جدید دریافت کنید.' };
  // Counted before the code is looked at, so guesses sent at the same time cannot exceed the limit.
  const [counted] = await db.update(otpCodes).set({ attempts: sql`${otpCodes.attempts} + 1` })
    .where(and(eq(otpCodes.id, row.id), lt(otpCodes.attempts, MAX_ATTEMPTS))).returning({ attempts: otpCodes.attempts });
  if (!counted) {
    await db.update(otpCodes).set({ consumedAt: new Date() }).where(eq(otpCodes.id, row.id));
    return { ok: false, status: 429, error: 'تعداد تلاش‌های نادرست زیاد بود. لطفاً کد جدید دریافت کنید.' };
  }
  if (!sameHash(row.codeHash, hashCode(purpose, phone, code))) {
    const left = MAX_ATTEMPTS - counted.attempts;
    return { ok: false, status: 400, error: left > 0 ? `کد وارد شده درست نیست. ${left.toLocaleString('fa-IR')} بار دیگر می‌توانید تلاش کنید.` : 'تعداد تلاش‌های نادرست زیاد بود. لطفاً کد جدید دریافت کنید.' };
  }
  // Only one request can consume the code, even if two arrive at the same time.
  const consumed = await db.update(otpCodes).set({ consumedAt: new Date() })
    .where(and(eq(otpCodes.id, row.id), isNull(otpCodes.consumedAt))).returning({ id: otpCodes.id });
  if (consumed.length === 0) return { ok: false, status: 400, error: 'این کد قبلاً استفاده شده است.' };
  return { ok: true };
}

function readCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const digits = toLatinDigits(value).replace(/\s/g, '');
  return new RegExp(`^\\d{${CODE_LENGTH}}$`).test(digits) ? digits : null;
}

/** Removes codes older than a day (they are kept briefly for the hourly limit). */
export async function pruneOtpCodes() {
  await db.delete(otpCodes).where(sql`${otpCodes.createdAt} < now() - interval '1 day'`);
}

export function registerAuthRoutes(app: Express) {
  app.get('/api/auth/config', asyncRoute(async (req, res) => {
    res.json({
      data: {
        phone: phoneLoginEnabled,
        // Ways to make a new account; people who already have one can always sign in.
        signupMethods: await signupMethods(),
        codeLength: CODE_LENGTH,
        resendSeconds: RESEND_COOLDOWN_MS / 1000,
      }
    });
  }));

  app.get('/api/auth/me', asyncRoute(async (req: AuthRequest, res) => {
    res.json({
      data: req.dbUser ? selfView(req.dbUser) : null,
      via: req.sessionId ? 'session' : null,
      // How a password account signs in; null for one that only uses SMS codes.
      signIn: req.dbUser ? await signInMethod(req.dbUser.id) : null,
    });
  }));

  app.post('/api/auth/otp/request', otpRequestLimiter, asyncRoute(async (req: AuthRequest, res) => {
    if (!phoneLoginEnabled) return res.status(503).json({ error: 'ورود با شماره موبایل در حال حاضر فعال نیست.' });
    const purpose: Purpose = ['LINK', 'CHANGE'].includes(req.body?.purpose) ? req.body.purpose : 'LOGIN';
    if (purpose !== 'LOGIN' && !req.dbUser) return notSignedIn(req, res);
    // The current number comes from the account, not from the request.
    const phone = purpose === 'CHANGE' ? req.dbUser!.phone : normalizeIranMobile(req.body?.phone);
    if (!phone) return res.status(400).json({ error: purpose === 'CHANGE' ? 'حساب شما شماره‌ای ندارد.' : 'شماره موبایل معتبر نیست. نمونه: ۰۹۱۲۳۴۵۶۷۸۹' });

    if (purpose === 'LINK') {
      const [owner] = await db.select({ id: users.id }).from(users).where(eq(users.phone, phone));
      if (owner && owner.id !== req.dbUser!.id) {
        return res.status(409).json({ error: 'این شماره به حساب دیگری متصل است. برای ادغام حساب‌ها با پشتیبانی تماس بگیرید.' });
      }
    }

    const recent = await db.select({ createdAt: otpCodes.createdAt, ip: otpCodes.ip }).from(otpCodes)
      .where(and(eq(otpCodes.phone, phone), gt(otpCodes.createdAt, new Date(Date.now() - 3600_000))))
      .orderBy(desc(otpCodes.createdAt));
    const last = recent[0]?.createdAt?.getTime() ?? 0;
    if (Date.now() - last < RESEND_COOLDOWN_MS) {
      const retryAfter = Math.ceil((RESEND_COOLDOWN_MS - (Date.now() - last)) / 1000);
      return res.status(429).json({ error: `برای دریافت کد جدید ${retryAfter.toLocaleString('fa-IR')} ثانیه صبر کنید.`, retryAfter });
    }
    // Counted per requester first: someone asking for codes for another person's number uses up their
    // own share and leaves the owner able to sign in.
    if (recent.filter(r => r.ip === (req.ip || null)).length >= MAX_CODES_PER_HOUR || recent.length >= MAX_CODES_PER_HOUR_ALL) {
      return res.status(429).json({ error: 'تعداد درخواست کد برای این شماره زیاد بوده است. یک ساعت دیگر تلاش کنید.', retryAfter: 3600 });
    }

    const code = String(crypto.randomInt(0, 10 ** CODE_LENGTH)).padStart(CODE_LENGTH, '0');
    // A new code replaces any earlier one for the same number.
    await db.update(otpCodes).set({ consumedAt: new Date() })
      .where(and(eq(otpCodes.phone, phone), eq(otpCodes.purpose, purpose), isNull(otpCodes.consumedAt)));
    const [row] = await db.insert(otpCodes).values({
      phone, purpose, codeHash: hashCode(purpose, phone, code), expiresAt: new Date(Date.now() + CODE_TTL_MS), ip: req.ip || null,
    }).returning({ id: otpCodes.id });

    try {
      await sendVerificationCode(phone, code);
    } catch (err) {
      await db.delete(otpCodes).where(eq(otpCodes.id, row.id));
      console.error('SMS send failed:', (err as Error).message);
      return res.status(502).json({ error: err instanceof SmsError ? 'ارسال پیامک انجام نشد. چند دقیقه دیگر دوباره تلاش کنید.' : 'خطا در ارسال کد' });
    }

    res.json({
      success: true,
      phone: maskMobile(phone),
      expiresIn: CODE_TTL_MS / 1000,
      resendIn: RESEND_COOLDOWN_MS / 1000,
      // Development convenience only: never returned by a real SMS provider or in production.
      ...(smsProvider === 'console' && process.env.NODE_ENV !== 'production' ? { devCode: code } : {}),
    });
  }));

  app.post('/api/auth/otp/verify', otpVerifyLimiter, asyncRoute(async (req: AuthRequest, res) => {
    if (!phoneLoginEnabled) return res.status(503).json({ error: 'ورود با شماره موبایل در حال حاضر فعال نیست.' });
    const phone = normalizeIranMobile(req.body?.phone);
    const code = readCode(req.body?.code);
    if (!phone || !code) return res.status(400).json({ error: 'شماره یا کد وارد شده معتبر نیست.' });

    const check = await consumeCode('LOGIN', phone, code);
    if (check.ok === false) return res.status(check.status).json({ error: check.error });

    let [user] = await db.select().from(users).where(eq(users.phone, phone));
    let created = false;
    if (!user) {
      // Said only after the code proved the number is theirs, so nobody can look up who has an account.
      if (!(await signupMethods()).includes('phone')) {
        return res.status(403).json({ error: 'با این شماره حسابی وجود ندارد و ثبت‌نام با شماره موبایل بسته است. از روش دیگری ثبت‌نام کنید.', code: 'SIGNUP_CLOSED' });
      }
      const name = typeof req.body?.name === 'string' && req.body.name.trim() ? req.body.name.trim() : `کاربر ${maskMobile(phone)}`;
      ({ user, created } = await createUserWithInvite({ uid: `acct:${crypto.randomUUID()}`, phone, name }, req.body?.inviteCode, { conflictTarget: 'phone', rewardKey: rewardKey(phone) }));
    }

    if (!(await signIn(req, res, user))) return;
    res.json({ data: selfView(user), created });
  }));

  // Attach a verified phone number to an account that has none (e.g. one created before phone
  // login, or by an admin), so its owner can sign in with an SMS code.
  app.post('/api/auth/phone/link', otpVerifyLimiter, requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const phone = normalizeIranMobile(req.body?.phone);
    const code = readCode(req.body?.code);
    if (!phone || !code) return res.status(400).json({ error: 'شماره یا کد وارد شده معتبر نیست.' });
    const me = req.dbUser!;
    const replacing = Boolean(me.phone && me.phone !== phone);
    // Whoever holds an unlocked phone or an open browser must not be able to move the account to
    // their own number: replacing one needs the password, or a code sent to the current number.
    if (replacing) {
      if (await signInMethod(me.id)) {
        const password = typeof req.body?.password === 'string' ? req.body.password.slice(0, 200) : '';
        if (!(await checkOwnPassword(me.id, password))) return res.status(400).json({ error: 'رمز عبور درست نیست.', code: 'PASSWORD_REQUIRED' });
      } else {
        const oldCode = readCode(req.body?.oldCode);
        if (!oldCode) return res.status(400).json({ error: 'کدی که به شماره فعلی شما فرستاده شده لازم است.', code: 'OLD_CODE_REQUIRED' });
        const old = await consumeCode('CHANGE', me.phone!, oldCode);
        if (old.ok === false) return res.status(old.status).json({ error: `شماره فعلی: ${old.error}`, code: 'OLD_CODE_REQUIRED' });
      }
    }
    const check = await consumeCode('LINK', phone, code);
    if (check.ok === false) return res.status(check.status).json({ error: check.error });
    const [owner] = await db.select({ id: users.id }).from(users).where(eq(users.phone, phone));
    if (owner && owner.id !== req.dbUser!.id) {
      return res.status(409).json({ error: 'این شماره به حساب دیگری متصل است. برای ادغام حساب‌ها با پشتیبانی تماس بگیرید.' });
    }
    // An invited account made without a phone number earns its invite reward now.
    const { user, inviter } = await db.transaction(async (tx) => {
      const [linked] = await tx.update(users).set({ phone }).where(eq(users.id, req.dbUser!.id)).returning();
      const inviter = await grantInviteReward(tx, linked, rewardKey(phone));
      const [user] = await tx.select().from(users).where(eq(users.id, linked.id));
      return { user, inviter };
    });
    if (inviter) announceInviteReward(inviter, user.name);
    if (replacing) {
      await destroyAllSessions(user.id, req.sessionId);
      notify(user.id, { type: 'ACCOUNT', title: 'شماره موبایل حساب عوض شد', body: `شماره جدید: ${maskMobile(phone)}. اگر کار شما نبوده، زود با پشتیبانی تماس بگیرید.`, url: '/support' }).catch(() => {});
    }
    res.json({ data: selfView(user), message: replacing ? 'شماره موبایل عوض شد و دستگاه‌های دیگر خارج شدند.' : 'شماره موبایل به حساب شما متصل شد.' });
  }));

  // Automated tests only: signs in as a throwaway account identified by e-mail, without SMS.
  // It exists only when TEST_LOGIN_SECRET (24+ characters) is set, and each request must carry
  // the same value in X-Test-Login. A real deployment never sets it.
  const testSecret = process.env.TEST_LOGIN_SECRET || '';
  if (testSecret.length >= 24) {
    console.warn('TEST_LOGIN_SECRET is set: /api/auth/test-login is enabled. Never set it on a real site.');
    const expected = crypto.createHash('sha256').update(testSecret).digest();
    app.post('/api/auth/test-login', asyncRoute(async (req, res) => {
      const given = crypto.createHash('sha256').update(String(req.headers['x-test-login'] || '')).digest();
      if (!crypto.timingSafeEqual(given, expected)) return res.status(404).json({ error: 'Not found' });
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      if (!/^[^@\s]+@[^@\s]+$/.test(email)) return res.status(400).json({ error: 'email required' });
      let [user] = await db.select().from(users).where(eq(users.email, email));
      let created = false;
      if (!user) {
        const name = typeof req.body?.name === 'string' && req.body.name.trim() ? req.body.name.trim() : email.split('@')[0];
        ({ user, created } = await createUserWithInvite({ uid: `test:${email}`, email, name }, req.body?.inviteCode, { rewardKey: `test:${email}` }));
      }
      const token = await signIn(req, res, user);
      if (!token) return;
      res.json({ data: selfView(user), created, token });
    }));
    // The signed-in test account, in the shape the old sign-up call answered with.
    app.post('/api/auth/test-sync', requireAuth, (req: AuthRequest, res) => {
      res.json({ data: selfView(req.dbUser!), created: false });
    });
  }

  app.post('/api/auth/logout', asyncRoute(async (req, res) => {
    await destroySession(req, res);
    res.json({ success: true });
  }));

  app.post('/api/auth/logout-all', requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    // Signs out every other device; the current one stays signed in.
    await destroyAllSessions(req.dbUser!.id, req.sessionId);
    res.json({ success: true, message: 'از همه دستگاه‌های دیگر خارج شدید.' });
  }));
}
