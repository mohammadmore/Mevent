import { Router } from 'express';
import {
  changePassword, createSession, endSession, login, registerAccount, resetPassword, signInMethod, TOKEN_PREFIX,
} from '../../src/db/accounts.ts';
import { normalizeIdentifier } from '../../src/lib/identifiers.ts';
import { HttpError, route } from '../lib/errors.ts';
import { readSettings } from '../lib/settings.ts';
import { changePasswordInput, loginInput, registerInput, resetInput } from '../lib/validation.ts';
import { assertNotBlocked, bearerToken, currentUser, requireAuth } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';

const TEN_MINUTES = 10 * 60_000;

/**
 * Accounts with a password. Runs before `authenticate`, so that a stale token
 * in the browser cannot stop someone from signing in again.
 */
export const localAuthRouter = Router();
const registerLimiter = createRateLimiter(20, 60 * 60_000);
const loginLimiter = createRateLimiter(40, TEN_MINUTES);
const resetLimiter = createRateLimiter(10, TEN_MINUTES);

localAuthRouter.post('/auth/register', registerLimiter, route(async (req, res) => {
  const input = registerInput.parse(req.body);
  if (!(await readSettings()).signup_methods.includes(input.method)) {
    throw new HttpError(403, 'ثبت‌نام با این روش فعال نیست.');
  }
  const account = await registerAccount(input);
  if (!account) throw new HttpError(409, 'پیش‌تر با این مشخصات ثبت‌نام شده است. اگر حساب شماست، وارد شوید.');
  res.status(201).json({ data: { token: await createSession(account.user.id), recoveryCode: account.recoveryCode, user: account.user } });
}));

localAuthRouter.post('/auth/login', loginLimiter, route(async (req, res) => {
  const { identifier, password } = loginInput.parse(req.body);
  const result = await login(normalizeIdentifier(identifier), password);
  if ('error' in result) {
    throw result.error === 'LOCKED'
      ? new HttpError(429, 'به‌دلیل تلاش‌های ناموفق، ورود به این حساب چند دقیقه بسته است.')
      : new HttpError(401, 'مشخصات ورود یا رمز عبور درست نیست.');
  }
  assertNotBlocked(result.user);
  res.json({ data: { token: await createSession(result.user.id), user: result.user } });
}));

localAuthRouter.post('/auth/reset', resetLimiter, route(async (req, res) => {
  const { identifier, recoveryCode, password } = resetInput.parse(req.body);
  const result = await resetPassword(normalizeIdentifier(identifier), recoveryCode, password);
  if (!result) throw new HttpError(400, 'مشخصات حساب یا کد بازیابی درست نیست.');
  assertNotBlocked(result.user);
  res.json({ data: { token: await createSession(result.user.id), recoveryCode: result.recoveryCode, user: result.user } });
}));

localAuthRouter.post('/auth/logout', route(async (req, res) => {
  const token = bearerToken(req);
  if (token?.startsWith(TOKEN_PREFIX)) await endSession(token);
  res.json({ success: true });
}));

/** Runs after `authenticate`. */
export const accountRouter = Router();

accountRouter.get('/auth/me', requireAuth, route(async (req, res) => {
  const user = currentUser(req);
  // Null for a Google account, which has no password here.
  res.json({ data: { user, signIn: await signInMethod(user.id) } });
}));

accountRouter.put('/auth/password', requireAuth, resetLimiter, route(async (req, res) => {
  const { currentPassword, password } = changePasswordInput.parse(req.body);
  const user = currentUser(req);
  const recoveryCode = await changePassword(user.id, currentPassword, password);
  if (!recoveryCode) throw new HttpError(400, 'رمز عبور فعلی درست نیست.');
  // Every device was signed out; this one continues with a new token.
  res.json({ data: { token: await createSession(user.id), recoveryCode } });
}));
