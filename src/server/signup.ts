import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { settings } from '../db/schema.ts';
import { SIGNUP_METHODS, type SignupMethod } from '../lib/identifiers.ts';
import { smsProvider } from '../lib/sms.ts';

// Which ways of making a new account are open. An admin chooses one, two or all three.

export const OTP_SECRET = process.env.OTP_SECRET || (process.env.NODE_ENV === 'production' ? '' : 'dev-only-otp-secret');
if (!OTP_SECRET) console.warn('OTP_SECRET is not set: phone login is disabled.');

export const phoneLoginEnabled = Boolean(smsProvider && OTP_SECRET);

export const SIGNUP_SETTING = 'signup_methods';

/** The methods that can work here: phone numbers need an SMS service. */
const usable = (methods: readonly SignupMethod[]) => methods.filter(m => m !== 'phone' || phoneLoginEnabled);

/** Cleans what an admin sent; null when it would leave nobody able to sign up. */
export function cleanSignupMethods(value: unknown): SignupMethod[] | null {
  if (!Array.isArray(value) || value.some(v => !SIGNUP_METHODS.includes(v))) return null;
  const methods = SIGNUP_METHODS.filter(m => value.includes(m));
  return usable(methods).length ? methods : null;
}

export async function signupMethods(): Promise<SignupMethod[]> {
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, SIGNUP_SETTING));
  const chosen = Array.isArray(row?.value) ? SIGNUP_METHODS.filter(m => (row.value as unknown[]).includes(m)) : [];
  return usable(chosen.length ? chosen : SIGNUP_METHODS);
}
