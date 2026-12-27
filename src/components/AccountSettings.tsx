import React, { useEffect, useState } from 'react';
import { KeyRound, Smartphone, UserX } from 'lucide-react';
import { api, showToast } from '../lib/apiClient';
import { useAuth } from '../lib/AuthContext';
import { useAppData } from '../lib/appData';
import { confirmDialog } from '../lib/dialog';
import { MIN_PASSWORD, type PasswordMethod } from '../lib/identifiers';
import { pNum } from '../lib/format';
import { navigate } from '../lib/router';
import { linkPhone } from '../lib/changePhone';
import { RecoveryCode } from './RecoveryCode';

const FIELD = 'field mt-1.5 w-full';
const ROW = 'w-full flex items-center gap-3 p-4 rounded-xl border border-gray-200 dark:border-white/10 text-right';

/** How this account signs in, changing its password, and deleting it. */
export function AccountSettings() {
  const { logout, config } = useAuth();
  const { profile, setProfile } = useAppData();
  const [signIn, setSignIn] = useState<{ method: PasswordMethod; identifier: string } | null>(null);
  const [open, setOpen] = useState<'password' | 'delete' | null>(null);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);

  useEffect(() => {
    api<{ signIn: typeof signIn }>('/api/auth/me', { silent: true }).then(d => setSignIn(d.signIn)).catch(() => {});
  }, []);

  const show = (panel: typeof open) => { setOpen(panel); setCurrent(''); setNext(''); };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api<{ recoveryCode: string; message: string }>('/api/auth/password', { method: 'PUT', body: { currentPassword: current, password: next } });
      setRecoveryCode(res.recoveryCode);
      show(null);
      showToast(res.message, 'success');
    } catch { /* toast shown */ } finally {
      setBusy(false);
    }
  };

  const deleteAccount = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const ok = await confirmDialog({
      title: 'حذف همیشگی حساب',
      message: 'نام، راه‌های تماس، ثبت‌نام‌ها، امتیازها، دوست‌ها و پیام‌هات پاک می‌شه و برنمی‌گرده. سوابق مالی خریدها بدون اسمت نگه داشته می‌شه.',
      confirmText: 'حسابم را حذف کن',
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      const res = await api<{ message: string }>('/api/users/me', { method: 'DELETE', body: { password: current } });
      showToast(res.message, 'info');
      await logout();
      navigate('/login', { replace: true });
    } catch { /* toast shown */ } finally {
      setBusy(false);
    }
  };

  const changePhone = async () => {
    const updated = await linkPhone({ currentPhone: profile?.phone, hasPassword: Boolean(signIn) });
    if (updated) setProfile(updated);
  };

  const password = (label: string, value: string, set: (v: string) => void, isNew = false) => (
    <label className="block">{label}
      <input required type="password" dir="ltr" minLength={isNew ? MIN_PASSWORD : undefined} autoComplete={isNew ? 'new-password' : 'current-password'} value={value} onChange={e => set(e.target.value)} className={FIELD} />
    </label>
  );
  const form = 'space-y-3 p-4 rounded-xl border border-gray-200 dark:border-white/10 text-sm text-gray-700 dark:text-gray-300';
  const cancel = <button type="button" onClick={() => show(null)} className="px-5 py-2.5 rounded-xl text-sm">انصراف</button>;

  return (
    <div className="card border rounded-2xl p-6">
      <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-2 flex items-center gap-2"><KeyRound className="w-5 h-5 text-brand-600 dark:text-brand-300" /> حساب و ورود</h3>
      <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
        روش ورود: {[
          signIn && <span key="p">{signIn.method === 'email' ? 'ایمیل' : 'نام کاربری'} <bdi dir="ltr" className="font-bold">{signIn.identifier}</bdi> و رمز عبور</span>,
          profile?.phone && <span key="s">{signIn && ' • '}کد پیامکی</span>,
        ]}
      </p>
      {recoveryCode && (
        <div className="mb-4 p-4 rounded-xl border border-brand-600/30 dark:border-brand-600/30">
          <RecoveryCode code={recoveryCode} onDone={() => setRecoveryCode(null)} doneLabel="یادداشت کردم" />
        </div>
      )}
      <div className="space-y-3">
        {signIn && (open === 'password' ? (
          <form onSubmit={changePassword} className={form}>
            {password('رمز عبور فعلی', current, setCurrent)}
            {password(`رمز عبور تازه (دست‌کم ${pNum(MIN_PASSWORD)} نویسه)`, next, setNext, true)}
            <button type="submit" disabled={busy} className="px-5 py-2.5 rounded-xl font-semibold bg-brand-600 dark:bg-brand-700 text-white disabled:opacity-60">ثبت رمز تازه</button>{cancel}
          </form>
        ) : (
          <button onClick={() => show('password')} className={`${ROW} hover:border-brand-600/50`}>
            <KeyRound className="w-5 h-5 text-gray-500" />
            <span><span className="block font-bold text-gray-900 dark:text-gray-100">تغییر رمز عبور</span><span className="text-xs text-gray-500">کد بازیابی تازه هم می‌گیری و دستگاه‌های دیگه خارج می‌شن</span></span>
          </button>
        ))}
        {config?.phone !== false && (
          <button onClick={changePhone} className={`${ROW} hover:border-brand-600/50`}>
            <Smartphone className="w-5 h-5 text-gray-500" />
            <span><span className="block font-bold text-gray-900 dark:text-gray-100">{profile?.phone ? 'تغییر شماره موبایل' : 'اتصال شماره موبایل'}</span><span className="text-xs text-gray-500">{profile?.phone ? 'خطت عوض شده؟ با رمز عبور یا کد شماره فعلی، شماره تازه بذار' : 'برای ورود با پیامک، دریافت بلیت با پیامک و پیدا کردن دوستان'}</span></span>
          </button>
        )}
        {open === 'delete' ? (
          <form onSubmit={deleteAccount} className={form}>
            {password('برای حذف حساب، رمز عبورت رو بنویس', current, setCurrent)}
            <button type="submit" disabled={busy} className="px-5 py-2.5 rounded-xl font-bold bg-red-600 text-white disabled:opacity-60">حذف حساب</button>{cancel}
          </form>
        ) : (
          <button onClick={() => (signIn ? show('delete') : deleteAccount())} disabled={busy} className={`${ROW} hover:border-red-300 hover:bg-red-50 dark:hover:bg-red-500/10`}>
            <UserX className="w-5 h-5 text-red-600 dark:text-red-400" />
            <span><span className="block font-bold text-red-600 dark:text-red-400">حذف حساب</span><span className="text-xs text-gray-500">اطلاعات شخصیت برای همیشه پاک می‌شه</span></span>
          </button>
        )}
      </div>
    </div>
  );
}
