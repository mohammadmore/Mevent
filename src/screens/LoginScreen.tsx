import { useEffect, useState, type FormEvent } from 'react';
import { Sparkles } from 'lucide-react';
import { RecoveryCode } from '../components/RecoveryCode';
import { apiFetch, errorMessage } from '../lib/apiClient';
import { useAuth } from '../lib/AuthContext';
import { SIGNUP_LABELS, SIGNUP_METHODS, type SignupMethod } from '../lib/identifiers';

type Mode = 'login' | 'register' | 'reset';

const FIELD = 'mt-1.5 w-full bg-gray-100 dark:bg-surface-2 border border-gray-300 dark:border-white/20 rounded-xl px-4 py-3 text-sm text-gray-900 dark:text-gray-100 outline-none focus:border-teal-600 dark:focus:border-accent';
const PRIMARY = 'w-full py-3 rounded-xl font-bold bg-teal-600 dark:bg-accent text-white dark:text-black hover:bg-teal-700 dark:hover:bg-accent-hover disabled:opacity-60';

const IDENTIFIER: Record<SignupMethod, { label: string; type: string; hint?: string; example: string }> = {
  email: { label: 'ایمیل', type: 'email', example: 'name@example.com' },
  phone: { label: 'شماره موبایل', type: 'tel', example: '0912 345 6789' },
  username: { label: 'نام کاربری', type: 'text', example: 'sara_1990', hint: 'ایمیل یا شماره لازم نیست. حروف انگلیسی، عدد و _' },
};

const GoogleIcon = () => (
  <svg viewBox="0 0 48 48" aria-hidden className="w-5 h-5">
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.7 1.2 9.2 3.6l6.9-6.9C35.9 2.4 30.5 0 24 0 14.6 0 6.5 5.4 2.6 13.2l8 6.2C12.5 13.7 17.7 9.5 24 9.5z" />
    <path fill="#4285F4" d="M47 24.6c0-1.6-.2-3.1-.4-4.6H24v9h12.9c-.6 3-2.2 5.5-4.8 7.2l7.7 6C44.4 38 47 32 47 24.6z" />
    <path fill="#FBBC05" d="M10.5 28.6A14.5 14.5 0 0 1 9.8 24c0-1.6.3-3.1.8-4.6l-8-6.2A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8z" />
    <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-4.9 2.3-8.2 2.3-6.3 0-11.5-4.2-13.4-9.9l-8 6.2C6.5 42.6 14.6 48 24 48z" />
  </svg>
);

export function LoginScreen() {
  const { loginWithGoogle, isLoggingIn, enter, notice } = useAuth();
  const [mode, setMode] = useState<Mode>('login');
  const [methods, setMethods] = useState<SignupMethod[]>([...SIGNUP_METHODS]);
  const [method, setMethod] = useState<SignupMethod>('email');
  const [form, setForm] = useState({ name: '', identifier: '', password: '', recoveryCode: '' });
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [created, setCreated] = useState<{ token: string; recoveryCode: string } | null>(null);

  useEffect(() => {
    apiFetch('/api/settings')
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        const allowed: SignupMethod[] = body?.data?.signup_methods ?? [];
        // When this fails the server still refuses a method that is turned off.
        if (allowed.length) {
          setMethods(allowed);
          setMethod((m) => (allowed.includes(m) ? m : allowed[0]));
        }
      })
      .catch(console.error);
  }, []);

  const open = (next: Mode) => {
    setMode(next);
    setError('');
    setForm((f) => ({ ...f, password: '', recoveryCode: '' }));
  };
  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }),
    required: true,
    className: FIELD,
  });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError('');
    const { name, identifier, password, recoveryCode } = form;
    const body = {
      login: { identifier, password },
      register: { method, identifier, name, password },
      reset: { identifier, recoveryCode, password },
    }[mode];
    try {
      const res = await apiFetch(`/api/auth/${mode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) return setError(await errorMessage(res, 'انجام نشد. دوباره تلاش کنید.'));
      const { data } = await res.json();
      if (data.recoveryCode) setCreated(data);
      else enter(data.token);
    } catch {
      setError('ارتباط با سرور برقرار نشد.');
    } finally {
      setSending(false);
    }
  };

  const card = 'w-full max-w-sm mx-auto bg-white dark:bg-surface border border-gray-200 dark:border-white/10 rounded-2xl p-6 shadow-sm';
  if (created) {
    return (
      <div className="h-full overflow-y-auto flex items-center px-4 py-8">
        <div className={card}><RecoveryCode code={created.recoveryCode} onDone={() => enter(created.token)} doneLabel="یادداشت کردم، ورود به میونت" /></div>
      </div>
    );
  }

  const identifier = mode === 'register'
    ? IDENTIFIER[method]
    : { label: 'ایمیل، شماره موبایل یا نام کاربری', type: 'text', example: '', hint: undefined };

  return (
    <div className="h-full overflow-y-auto px-4 py-8">
      <div className="min-h-full flex flex-col items-center justify-center gap-6">
        <div className="text-center">
          <div className="w-16 h-16 mx-auto mb-4 bg-teal-600/20 dark:bg-accent/20 rounded-3xl flex items-center justify-center text-teal-600 dark:text-accent rotate-12">
            <Sparkles className="w-8 h-8" />
          </div>
          <h1 className="text-3xl font-bold text-olive dark:text-gray-100 mb-1">Mevent</h1>
          <p className="text-gray-600 dark:text-gray-400">کشف رویدادها و ارتباط با افراد</p>
        </div>

        <div className={card}>
          {notice && <p role="alert" className="mb-4 p-3 rounded-xl text-sm bg-amber-100 dark:bg-amber-500/15 text-amber-900 dark:text-amber-200">{notice}</p>}

          {mode === 'reset' ? (
            <h2 className="font-bold text-lg text-olive dark:text-gray-100 mb-4">رمز تازه با کد بازیابی</h2>
          ) : (
            <div role="group" aria-label="ورود یا ثبت‌نام" className="grid grid-cols-2 gap-1 p-1 mb-5 rounded-xl bg-gray-100 dark:bg-surface-2">
              {([['login', 'ورود'], ['register', 'ثبت‌نام']] as const).map(([id, label]) => (
                <button key={id} type="button" aria-pressed={mode === id} onClick={() => open(id)} className={`py-2 rounded-lg text-sm font-bold ${mode === id ? 'bg-white dark:bg-surface text-teal-700 dark:text-accent shadow-sm' : 'text-gray-600 dark:text-gray-400'}`}>
                  {label}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={submit} className="space-y-4 text-sm font-medium text-gray-700 dark:text-gray-300">
            {mode === 'register' && (
              <>
                {methods.length > 1 && (
                  <div role="group" aria-label="روش ثبت‌نام" className="flex flex-wrap gap-2">
                    {methods.map((m) => (
                      <button key={m} type="button" aria-pressed={method === m} onClick={() => { setMethod(m); setForm({ ...form, identifier: '' }); setError(''); }} className={`px-3 py-1.5 rounded-lg text-xs border ${method === m ? 'bg-teal-600 dark:bg-accent text-white dark:text-black border-transparent font-bold' : 'border-gray-300 dark:border-white/20'}`}>
                        {SIGNUP_LABELS[m]}
                      </button>
                    ))}
                  </div>
                )}
                <label className="block">نام نمایشی<input type="text" autoComplete="name" maxLength={100} {...field('name')} /></label>
              </>
            )}
            <label className="block">
              {identifier.label}
              <input key={mode === 'register' ? method : 'any'} type={identifier.type} dir="ltr" autoCapitalize="none" autoComplete="username" placeholder={identifier.example} {...field('identifier')} />
              {identifier.hint && <span className="block mt-1 text-xs font-normal text-gray-600 dark:text-gray-400">{identifier.hint}</span>}
            </label>
            {mode === 'reset' && (
              <label className="block">کد بازیابی<input type="text" dir="ltr" autoComplete="off" {...field('recoveryCode')} /></label>
            )}
            <label className="block">
              {mode === 'reset' ? 'رمز عبور تازه' : 'رمز عبور'}
              <input type="password" dir="ltr" minLength={mode === 'login' ? undefined : 8} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} {...field('password')} />
              {mode !== 'login' && <span className="block mt-1 text-xs font-normal text-gray-600 dark:text-gray-400">دست‌کم ۸ نویسه</span>}
            </label>
            {error && <p role="alert" className="text-red-600 dark:text-red-400">{error}</p>}
            <button type="submit" disabled={sending} className={PRIMARY}>
              {sending ? 'کمی صبر کنید...' : { login: 'ورود', register: 'ساخت حساب', reset: 'ثبت رمز تازه' }[mode]}
            </button>
          </form>

          {mode !== 'register' && (
            <button type="button" onClick={() => open(mode === 'reset' ? 'login' : 'reset')} className="mt-4 text-sm text-teal-700 dark:text-accent hover:underline">
              {mode === 'reset' ? 'بازگشت به ورود' : 'رمز عبور را فراموش کرده‌ام'}
            </button>
          )}
          {mode === 'reset' && (
            <p className="mt-3 text-xs leading-relaxed text-gray-600 dark:text-gray-400">کد بازیابی را هنگام ثبت‌نام گرفته‌اید. اگر آن را ندارید، از مدیر سامانه کد تازه بخواهید.</p>
          )}

          {mode !== 'reset' && (mode === 'login' || methods.includes('email')) && (
            <>
              <div className="my-5 flex items-center gap-3 text-xs text-gray-500 dark:text-gray-400">
                <span className="flex-1 h-px bg-gray-200 dark:bg-white/10" /> یا <span className="flex-1 h-px bg-gray-200 dark:bg-white/10" />
              </div>
              <button type="button" onClick={loginWithGoogle} disabled={isLoggingIn} className="w-full border border-gray-300 dark:border-white/20 text-gray-800 dark:text-gray-200 py-3 rounded-xl font-bold flex items-center justify-center gap-3 hover:bg-gray-100 dark:hover:bg-surface-2 disabled:opacity-60">
                <GoogleIcon />
                {isLoggingIn ? 'در حال ورود...' : 'ادامه با حساب گوگل'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
