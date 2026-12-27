import React, { useEffect, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { api, showToast } from '../../lib/apiClient';
import { SIGNUP_LABELS, SIGNUP_METHODS, type SignupMethod } from '../../lib/identifiers';
import type { AuthConfig } from '../../lib/AuthContext';

const HINTS: Record<SignupMethod, string> = {
  phone: 'با کد پیامکی تأیید می‌شود',
  email: 'ایمیل و رمز عبور؛ ایمیل تأیید نمی‌شود',
  username: 'فقط نام کاربری و رمز عبور، بدون راه تماس',
};

/** Which ways of making a new account are open: any one, two or all three. */
export function SignupMethodsForm() {
  const [methods, setMethods] = useState<SignupMethod[] | null>(null);
  const [sms, setSms] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([
      api<{ data: Record<string, any> }>('/api/admin/settings', { silent: true }),
      api<{ data: AuthConfig }>('/api/auth/config', { silent: true }),
    ]).then(([settings, config]) => {
      const saved = settings.data.signup_methods;
      setMethods(Array.isArray(saved) && saved.length ? saved : [...SIGNUP_METHODS]);
      setSms(config.data.phone);
    }).catch(() => showToast('دریافت روش‌های ثبت‌نام انجام نشد.', 'error'));
  }, []);
  if (!methods) return null;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api('/api/admin/settings', { method: 'PUT', body: { key: 'signup_methods', value: methods } });
      showToast('روش‌های ثبت‌نام ذخیره شد.', 'success');
    } catch { /* toast shown */ } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-4 pt-6 border-t border-gray-200 dark:border-white/10 mt-6">
      <h3 className="font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2"><UserPlus className="w-5 h-5 text-brand-600 dark:text-brand-300" /> روش‌های ثبت‌نام</h3>
      <p className="text-xs text-gray-500">یک، دو یا هر سه روش را باز بگذارید. این تنظیم فقط برای حساب‌های تازه است؛ کسانی که حساب دارند همیشه می‌توانند وارد شوند.</p>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {SIGNUP_METHODS.map(m => (
          <label key={m} className="flex items-start gap-3 p-3 rounded-xl border border-gray-200 dark:border-white/10 soft cursor-pointer">
            <input type="checkbox" checked={methods.includes(m)} onChange={e => setMethods(e.target.checked ? [...methods, m] : methods.filter(x => x !== m))} className="w-5 h-5 mt-0.5 shrink-0 accent-brand-600 dark:accent-brand-400" />
            <span>
              <span className="block text-sm font-semibold text-gray-900 dark:text-gray-100">{SIGNUP_LABELS[m]}</span>
              <span className="block text-xs text-gray-500 mt-0.5">{HINTS[m]}</span>
              {m === 'phone' && !sms && <span className="block text-xs text-amber-700 dark:text-amber-300 mt-1">سرویس پیامک تنظیم نشده است؛ تا آن زمان این روش نمایش داده نمی‌شود.</span>}
            </span>
          </label>
        ))}
      </div>
      {!methods.length && <p role="alert" className="text-sm text-red-600 dark:text-red-400">دست‌کم یک روش باید روشن بماند.</p>}
      <button disabled={saving || !methods.length} className="px-5 py-2.5 rounded-xl bg-brand-600 dark:bg-brand-700 text-white font-semibold text-sm disabled:opacity-60">
        {saving ? 'در حال ذخیره...' : 'ذخیره روش‌های ثبت‌نام'}
      </button>
    </form>
  );
}
