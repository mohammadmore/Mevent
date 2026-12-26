import { Express } from 'express';
import { AuthRequest, requireAuth } from '../../middleware/auth.ts';
import { asyncRoute, createRateLimiter, limiters } from '../infra.ts';
import { MIN_PASSWORD, normalizeEmail, normalizeIdentifier, normalizeUsername, type PasswordMethod } from '../../lib/identifiers.ts';
import { selfView } from '../accounts.ts';
import { changePassword, checkOwnPassword, passwordLogin, registerAccount, resetPassword, signInMethod } from '../credentials.ts';
import { deleteAccount } from '../deleteAccount.ts';
import { destroyAllSessions, destroySession } from '../session.ts';
import { signupMethods } from '../signup.ts';
import { nudgeWaitlist } from '../waitlist.ts';
import { invalidateCachePattern } from '../../lib/sharedStore.ts';
import { signIn } from './auth.ts';
import { expireStaleOrders, settleGatewayOrders } from './commerce.ts';

// Accounts with a password (e-mail or username), and deleting an account of any kind.

const registerLimiter = createRateLimiter('register', 30, 60 * 60_000);
const loginLimiter = createRateLimiter('password-login', 30, 10 * 60_000);

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const MAX_PASSWORD = 200;
const badPassword = (v: unknown) => typeof v !== 'string' || v.length < MIN_PASSWORD || v.length > MAX_PASSWORD;
const PASSWORD_RULE = `رمز عبور باید دست‌کم ${MIN_PASSWORD.toLocaleString('fa-IR')} نویسه باشد.`;

export function registerAccountRoutes(app: Express) {
  app.post('/api/auth/register', registerLimiter, asyncRoute(async (req, res) => {
    const method = req.body?.method as PasswordMethod;
    if (method !== 'email' && method !== 'username') return res.status(400).json({ error: 'روش ثبت‌نام نامعتبر است.' });
    if (!(await signupMethods()).includes(method)) return res.status(403).json({ error: 'ثبت‌نام با این روش بسته است.', code: 'SIGNUP_CLOSED' });
    const raw = text(req.body?.identifier, 250);
    const identifier = method === 'email' ? normalizeEmail(raw) : normalizeUsername(raw);
    if (!identifier) {
      return res.status(400).json({ error: method === 'email' ? 'ایمیل معتبر نیست.' : 'نام کاربری باید ۳ تا ۳۰ نویسه باشد، با حرف انگلیسی شروع شود و فقط حرف انگلیسی، عدد و _ داشته باشد.' });
    }
    const name = text(req.body?.name, 100).trim();
    if (!name) return res.status(400).json({ error: 'نام خود را بنویسید.' });
    if (badPassword(req.body?.password)) return res.status(400).json({ error: PASSWORD_RULE });

    const created = await registerAccount({ method, identifier, name, password: req.body.password, inviteCode: req.body?.inviteCode });
    if (!created) return res.status(409).json({ error: method === 'email' ? 'با این ایمیل قبلاً حساب ساخته شده است. وارد شوید.' : 'این نام کاربری گرفته شده است.' });
    if (!(await signIn(req, res, created.user))) return;
    res.status(201).json({ data: selfView(created.user), created: true, recoveryCode: created.recoveryCode });
  }));

  app.post('/api/auth/login', loginLimiter, asyncRoute(async (req, res) => {
    const password = req.body?.password;
    if (typeof password !== 'string' || !password || password.length > MAX_PASSWORD) return res.status(400).json({ error: 'رمز عبور را وارد کنید.' });
    const result = await passwordLogin(normalizeIdentifier(text(req.body?.identifier, 250)), password, req.ip || 'unknown');
    if ('error' in result) {
      return result.error === 'LOCKED'
        ? res.status(429).json({ error: 'به خاطر تلاش‌های نادرست، ورود به این حساب ۱۰ دقیقه بسته شده است. اگر رمز را فراموش کرده‌اید از کد بازیابی استفاده کنید.' })
        : res.status(401).json({ error: 'ایمیل/نام کاربری یا رمز عبور درست نیست.' });
    }
    if (!(await signIn(req, res, result.user))) return;
    res.json({ data: selfView(result.user), created: false });
  }));

  app.post('/api/auth/reset', loginLimiter, asyncRoute(async (req, res) => {
    if (badPassword(req.body?.password)) return res.status(400).json({ error: PASSWORD_RULE });
    const result = await resetPassword(normalizeIdentifier(text(req.body?.identifier, 250)), text(req.body?.recoveryCode, 60), req.body.password);
    if (!result) return res.status(400).json({ error: 'نام حساب یا کد بازیابی درست نیست.' });
    await destroyAllSessions(result.user.id);
    if (!(await signIn(req, res, result.user))) return;
    res.json({ data: selfView(result.user), created: false, recoveryCode: result.recoveryCode });
  }));

  app.put('/api/auth/password', limiters.account, requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    if (badPassword(req.body?.password)) return res.status(400).json({ error: PASSWORD_RULE });
    const recoveryCode = await changePassword(req.dbUser!.id, text(req.body?.currentPassword, MAX_PASSWORD), req.body.password);
    if (!recoveryCode) return res.status(400).json({ error: 'رمز عبور فعلی درست نیست.' });
    await destroyAllSessions(req.dbUser!.id, req.sessionId);
    res.json({ recoveryCode, message: 'رمز عبور عوض شد و دستگاه‌های دیگر خارج شدند.' });
  }));

  app.delete('/api/users/me', limiters.account, requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const me = req.dbUser!;
    // An unlocked phone left on a table is not enough to delete an account that has a password.
    if (await signInMethod(me.id) && !(await checkOwnPassword(me.id, text(req.body?.password, MAX_PASSWORD)))) {
      return res.status(400).json({ error: 'رمز عبور درست نیست.', code: 'PASSWORD_REQUIRED' });
    }
    await expireStaleOrders();
    await settleGatewayOrders();
    const result = await deleteAccount(me.id);
    if ('error' in result) return res.status(409).json({ error: result.error });
    await destroySession(req, res);
    invalidateCachePattern('leaderboard');
    invalidateCachePattern('admin_stats');
    for (const id of result.freedEvents) nudgeWaitlist(id);
    res.json({ success: true, message: 'حساب شما حذف شد.' });
  }));
}
