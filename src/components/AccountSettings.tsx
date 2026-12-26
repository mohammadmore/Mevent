import { useState, type FormEvent } from 'react';
import { KeyRound, UserX } from 'lucide-react';
import { apiFetch, errorMessage, showToast } from '../lib/apiClient';
import { useAuth } from '../lib/AuthContext';
import { SIGNUP_LABELS } from '../lib/identifiers';
import { setLocalToken } from '../lib/session';
import { RecoveryCode } from './RecoveryCode';

const FIELD = 'mt-1.5 w-full bg-gray-100 dark:bg-surface-2 border border-gray-300 dark:border-white/20 rounded-xl px-4 py-2.5 text-sm text-gray-900 dark:text-gray-100';

/** Changing the password and deleting the account. */
export function AccountSettings() {
  const { signIn, logout } = useAuth();
  const [changing, setChanging] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [sending, setSending] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);

  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      const res = await apiFetch('/api/auth/password', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, password }),
      });
      if (!res.ok) return showToast(await errorMessage(res, 'رمز عبور عوض نشد.'), 'error');
      const { data } = await res.json();
      setLocalToken(data.token);
      setRecoveryCode(data.recoveryCode);
      setCurrentPassword('');
      setPassword('');
      setChanging(false);
      showToast('رمز عبور عوض شد و نشست‌های دیگر بسته شدند.', 'success');
    } catch {
      showToast('خطا در ارتباط با سرور', 'error');
    } finally {
      setSending(false);
    }
  };

  const deleteAccount = async () => {
    if (!confirm('حساب شما و داده‌های شخصی‌تان برای همیشه حذف شود؟ این کار برگشت‌پذیر نیست.')) return;
    try {
      const res = await apiFetch('/api/users/me', { method: 'DELETE' });
      if (!res.ok) return showToast(await errorMessage(res, 'حساب حذف نشد.'), 'error');
      showToast('حساب شما حذف شد.', 'info');
      await logout();
    } catch {
      showToast('خطا در ارتباط با سرور', 'error');
    }
  };

  const row = 'w-full flex items-center gap-3 p-4 rounded-xl border border-gray-200 dark:border-white/10 text-right transition-colors';
  return (
    <div className="bg-white/90 dark:bg-surface border border-gray-200 dark:border-white/10 rounded-2xl p-6 shadow-sm">
      <h3 className="text-lg font-bold text-olive dark:text-gray-100 mb-4 flex items-center gap-2">
        <KeyRound className="w-5 h-5 text-teal-600 dark:text-accent" /> حساب و ورود
      </h3>
      <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
        {signIn
          ? <>روش ورود: {SIGNUP_LABELS[signIn.method]} — <bdi dir="ltr" className="font-bold text-gray-800 dark:text-gray-200">{signIn.identifier}</bdi></>
          : 'روش ورود: حساب گوگل'}
      </p>

      {recoveryCode && (
        <div className="mb-4 p-4 rounded-xl border border-teal-600/30 dark:border-accent/30">
          <RecoveryCode code={recoveryCode} onDone={() => setRecoveryCode(null)} doneLabel="یادداشت کردم" />
        </div>
      )}
      <div className="space-y-3">
        {signIn && !changing && (
          <button onClick={() => setChanging(true)} className={`${row} hover:border-teal-600/50 dark:hover:border-accent/50`}>
            <KeyRound className="w-5 h-5 text-gray-600 dark:text-gray-400" />
            <span>
              <span className="block font-bold text-gray-900 dark:text-gray-100">تغییر رمز عبور</span>
              <span className="block text-xs text-gray-600 dark:text-gray-400">کد بازیابی تازه هم می‌گیرید</span>
            </span>
          </button>
        )}
        {changing && (
          <form onSubmit={changePassword} className="space-y-3 p-4 rounded-xl border border-gray-200 dark:border-white/10 text-sm text-gray-700 dark:text-gray-300">
            <label className="block">رمز عبور فعلی<input required type="password" dir="ltr" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className={FIELD} /></label>
            <label className="block">رمز عبور تازه (دست‌کم ۸ نویسه)<input required minLength={8} type="password" dir="ltr" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={FIELD} /></label>
            <div className="flex gap-2">
              <button type="submit" disabled={sending} className="px-5 py-2 rounded-xl font-bold bg-teal-600 dark:bg-accent text-white dark:text-black disabled:opacity-60">ثبت</button>
              <button type="button" onClick={() => setChanging(false)} className="px-5 py-2 rounded-xl">انصراف</button>
            </div>
          </form>
        )}
        <button onClick={deleteAccount} className={`${row} text-red-600 dark:text-red-400 hover:border-red-500/50 hover:bg-red-500/10`}>
          <UserX className="w-5 h-5" />
          <span>
            <span className="block font-bold">حذف حساب</span>
            <span className="block text-xs text-gray-600 dark:text-gray-400">اطلاعات شخصی، ثبت‌نام‌ها و علاقه‌مندی‌ها پاک می‌شود</span>
          </span>
        </button>
      </div>
    </div>
  );
}
