import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

// settings.env: the settings made by the setup page, which the site owner can edit later.

export const SETTINGS_FILE = path.join(process.cwd(), 'settings.env');

/** Reads settings.env and .env. A variable set on the host itself (and not empty) wins. */
export function loadSettings(files = [SETTINGS_FILE, path.join(process.cwd(), '.env')]) {
  for (const file of files) {
    if (!fs.existsSync(file)) continue;
    // A Windows editor may add an invisible mark at the start, which would spoil the first name.
    const values = dotenv.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    for (const [name, value] of Object.entries(values)) if (value && !process.env[name]) process.env[name] = value;
  }
}

/** Only on a real site that has no database settings at all. */
export const needsSetup = () => process.env.NODE_ENV === 'production'
  && !process.env.SQL_HOST && !process.env.SQL_USER && !process.env.SQL_DB_NAME;

/** Quotes a value so that it reads back exactly; null when that is not possible. */
export function quoteSetting(value: string): string | null {
  if (/[\r\n]/.test(value)) return null;
  const quote = ["'", '`'].find(q => !value.includes(q)) ?? (value.includes('"') || value.includes('\\') ? null : '"');
  return quote && quote + value + quote;
}

/** The text of settings.env: every setting an owner may need, with a Persian explanation. */
export function settingsText(values: Record<string, string>): string {
  const line = (name: string) => {
    const quoted = quoteSetting(values[name] ?? '');
    if (quoted === null) throw new Error(`${name} cannot be stored`);
    return `${name}=${quoted}`;
  };
  const group = (title: string, ...names: string[]) => [`# ${title}`, ...names.map(line), ''];
  return [
    '# تنظیمات می‌ونت. مقدار هر خط را بین دو علامت \' بنویسید، ذخیره کنید و برنامه را Restart کنید.',
    '# این فایل رمز دارد: آن را برای کسی نفرستید و پاکش نکنید.',
    '',
    ...group('آدرس سایت', 'APP_URL', 'BASE_PATH'),
    ...group('پایگاه داده', 'SQL_HOST', 'PGPORT', 'SQL_DB_NAME', 'SQL_USER', 'SQL_PASSWORD'),
    ...group('ساخته‌شده به‌صورت خودکار؛ تغییر ندهید', 'OTP_SECRET', 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT'),
    ...group('پیامک ورود: kavenegar یا smsir (خالی = ورود فقط با رمز)', 'SMS_PROVIDER'),
    ...group('کاوه‌نگار: کلید API و نام الگوی کد ورود', 'KAVENEGAR_API_KEY', 'KAVENEGAR_OTP_TEMPLATE'),
    ...group('sms.ir: کلید API و شماره‌ی الگوی کد ورود', 'SMSIR_API_KEY', 'SMSIR_OTP_TEMPLATE_ID'),
    ...group('زرین‌پال: کد پذیرنده (خالی = فروش بلیت پولی بسته است)', 'ZARINPAL_MERCHANT_ID'),
    ...group('فضای ابری عکس‌ها، سازگار با S3 (خالی = عکس‌ها روی همین هاست می‌مانند)', 'S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY', 'S3_SECRET_KEY'),
    ...group('کلید نقشه‌ی Map.ir (اختیاری)', 'MAPIR_API_KEY'),
    '# بقیه‌ی تنظیمات اختیاری (مثل الگوهای پیامک اعلان) در فایل .env.example پروژه توضیح داده شده‌اند.',
    '',
  ].join('\n');
}
