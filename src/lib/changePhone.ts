import { api, ApiError, showToast } from './apiClient';
import { promptDialog } from './dialog';
import { normalizeIranMobile, toLatinDigits } from './phone';

/**
 * Links a mobile number to the account, or replaces the one it has. Replacing asks for the password,
 * or for a code sent to the current number, so that an unlocked phone is not enough to take the account.
 * Returns the updated profile, or null when the person stopped.
 */
export async function linkPhone(opts: { currentPhone?: string | null; hasPassword: boolean }): Promise<any | null> {
  const replacing = Boolean(opts.currentPhone);
  const raw = await promptDialog({
    title: replacing ? 'تغییر شماره موبایل' : 'اتصال شماره موبایل',
    message: replacing ? 'شماره تازه را وارد کنید. از این پس پیامک‌ها و کد ورود به این شماره می‌رسد.' : 'با این شماره می‌توانید همیشه با پیامک وارد حسابتان شوید.',
    placeholder: '09123456789', confirmText: 'ارسال کد', inputMode: 'tel',
  });
  if (!raw) return null;
  const phone = normalizeIranMobile(raw);
  if (!phone) { showToast('شماره موبایل معتبر نیست.', 'error'); return null; }
  if (phone === opts.currentPhone) { showToast('این شماره همین حالا به حساب شما متصل است.', 'info'); return null; }

  const askCode = async (body: Record<string, unknown>, where: string) => {
    const sent = await api<any>('/api/auth/otp/request', { body });
    const code = await promptDialog({
      title: 'کد تأیید', message: `کد ارسال‌شده به ${where} را وارد کنید.${sent.devCode ? ` (محیط توسعه: ${sent.devCode})` : ''}`,
      placeholder: '••••••', confirmText: 'تأیید', inputMode: 'numeric', autoComplete: 'one-time-code',
    });
    return code && toLatinDigits(code);
  };

  try {
    const proof: Record<string, string> = {};
    if (replacing && opts.hasPassword) {
      const password = await promptDialog({ title: 'رمز عبور', message: 'برای تغییر شماره، رمز عبور حسابتان را وارد کنید.', confirmText: 'ادامه', type: 'password', autoComplete: 'current-password' });
      if (!password) return null;
      proof.password = password;
    } else if (replacing) {
      const oldCode = await askCode({ purpose: 'CHANGE' }, 'شماره فعلی');
      if (!oldCode) return null;
      proof.oldCode = oldCode;
    }
    const code = await askCode({ purpose: 'LINK', phone }, 'شماره تازه');
    if (!code) return null;
    const res = await api<{ data: any; message: string }>('/api/auth/phone/link', { body: { phone, code, ...proof } });
    showToast(res.message, 'success');
    return res.data;
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    return null; // toast shown
  }
}
