/** The three ways to make an account with a password. `username` needs no contact details. */
export const SIGNUP_METHODS = ['email', 'phone', 'username'] as const;
export type SignupMethod = (typeof SIGNUP_METHODS)[number];

export const SIGNUP_LABELS: Record<SignupMethod, string> = {
  email: 'ایمیل',
  phone: 'شماره موبایل',
  username: 'بدون ایمیل و شماره',
};

/** Persian and Arabic digits as Latin ones. */
export const latinDigits = (text: string) =>
  text.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));

// Each function returns the one form that is stored, or null when the text is not valid.

export function normalizeEmail(raw: string): string | null {
  const email = latinDigits(raw).trim().toLowerCase();
  return email.length <= 200 && /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email) ? email : null;
}

/** An Iranian mobile number, however it was typed, as +989xxxxxxxxx. */
export function normalizePhone(raw: string): string | null {
  const digits = latinDigits(raw).replace(/[\s\-().\u200c-\u200f]/g, '');
  const match = digits.match(/^(?:\+98|0098|98|0)?(9\d{9})$/);
  return match ? `+98${match[1]}` : null;
}

export function normalizeUsername(raw: string): string | null {
  const name = latinDigits(raw).trim().toLowerCase();
  return /^[a-z][a-z0-9_]{2,29}$/.test(name) ? name : null;
}

/** For signing in, where one field takes any of the three. */
export const normalizeIdentifier = (raw: string): string | null =>
  raw.includes('@') ? normalizeEmail(raw) : normalizePhone(raw) ?? normalizeUsername(raw);
