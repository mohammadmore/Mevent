import { toLatinDigits } from './phone.ts';

// The ways to make an account. "phone" is confirmed with an SMS code; "email" and "username" use a
// password. A username needs no contact details at all.
export const SIGNUP_METHODS = ['phone', 'email', 'username'] as const;
export type SignupMethod = (typeof SIGNUP_METHODS)[number];
export type PasswordMethod = Exclude<SignupMethod, 'phone'>;

export const SIGNUP_LABELS: Record<SignupMethod, string> = {
  phone: 'شماره موبایل',
  email: 'ایمیل',
  username: 'بدون ایمیل و شماره',
};

export const MIN_PASSWORD = 8;

// Each function returns the one form that is stored, or null when the text is not valid.

export function normalizeEmail(raw: string): string | null {
  const email = toLatinDigits(raw).trim().toLowerCase();
  return email.length <= 200 && /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email) ? email : null;
}

export function normalizeUsername(raw: string): string | null {
  const name = toLatinDigits(raw).trim().toLowerCase();
  return /^[a-z][a-z0-9_]{2,29}$/.test(name) ? name : null;
}

/** For signing in with a password, where one field takes an e-mail or a username. */
export const normalizeIdentifier = (raw: string): string | null => (raw.includes('@') ? normalizeEmail(raw) : normalizeUsername(raw));

