import React, { useEffect, useState } from 'react';
import Brand from '../components/Brand';
import { PhoneLogin } from '../components/PhoneLogin';
import { RecoveryCode } from '../components/RecoveryCode';
import { Choice, SlideGroup } from '../components/Slide';
import { withBase } from '../lib/basePath';
import { ApiError } from '../lib/apiClient';
import { useAuth, type SignInResult } from '../lib/AuthContext';
import { MIN_PASSWORD, SIGNUP_LABELS, type PasswordMethod, type SignupMethod } from '../lib/identifiers';
import { navigate } from '../lib/router';
import { pNum } from '../lib/format';

type Mode = 'login' | 'register' | 'reset';

const FIELD = 'mt-1.5 w-full glass border rounded-xl px-4 py-3 text-base outline-none focus:ring-2 focus:ring-teal-600 dark:focus:ring-[#8B5CF6]/40';
const PRIMARY = 'w-full bg-teal-600 dark:bg-[#7C3AED] text-white py-3.5 rounded-xl font-bold disabled:opacity-50';
const LINK = 'text-sm font-bold text-teal-600 dark:text-[#C4B5FD] py-2.5';

const IDENTIFIER: Record<PasswordMethod, { label: string; type: string; example: string; hint: string }> = {
  email: { label: 'ایمیل', type: 'email', example: 'name@example.com', hint: 'فقط برای ورود استفاده می‌شود.' },
  username: { label: 'نام کاربری', type: 'text', example: 'sara_1990', hint: 'ایمیل یا شماره لازم نیست. حرف انگلیسی، عدد و _' },
};

function Tabs<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <SlideGroup>
      <div role="group" aria-label={label} className="flex gap-1 p-1 rounded-xl glass-soft border">
        {options.map(([id, text]) => (
          <Choice key={id} selected={value === id} aria-pressed={value === id} onClick={() => onChange(id)} pill="rounded-lg bg-teal-600 dark:bg-[#7C3AED]"
            className={`flex-1 min-h-[44px] px-2 rounded-lg text-sm font-bold ${value === id ? 'text-white' : 'text-gray-600 dark:text-gray-300'}`}>
            {text}
          </Choice>
        ))}
      </div>
    </SlideGroup>
  );
}

/** Sign-in with a password, sign-up with an e-mail or username, and a new password with the recovery code. */
function PasswordForm({ mode, method, onForgot, onNewCode }: { mode: Mode; method: PasswordMethod; onForgot: () => void; onNewCode: (result: SignInResult) => void }) {
  const { passwordAuth, enter } = useAuth();
  const [form, setForm] = useState({ name: '', identifier: '', password: '', recoveryCode: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => { setForm({ ...form, [key]: e.target.value }); setError(''); },
    required: true,
    className: FIELD,
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const { name, identifier, password, recoveryCode } = form;
    try {
      const result = await passwordAuth(mode, {
        identifier, password,
        ...(mode === 'register' ? { method, name } : {}),
        ...(mode === 'reset' ? { recoveryCode } : {}),
      });
      if (result.recoveryCode) onNewCode(result);
      else enter(result);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'انجام نشد. دوباره تلاش کنید.');
    } finally {
      setBusy(false);
    }
  };

  const id = mode === 'register' ? IDENTIFIER[method] : { label: 'ایمیل یا نام کاربری', type: 'text', example: '', hint: '' };
  return (
    <form onSubmit={submit} className="space-y-4 text-right text-sm font-bold text-gray-700 dark:text-gray-300">
      {mode === 'register' && <label className="block">نام شما<input type="text" autoComplete="name" maxLength={100} {...field('name')} /></label>}
      <label className="block">
        {id.label}
        <input type={id.type} dir="ltr" autoCapitalize="none" autoComplete="username" placeholder={id.example} {...field('identifier')} />
        {id.hint && <span className="block mt-1 text-xs font-normal text-gray-500 dark:text-gray-400">{id.hint}</span>}
      </label>
      {mode === 'reset' && <label className="block">کد بازیابی<input type="text" dir="ltr" autoComplete="off" autoCapitalize="characters" {...field('recoveryCode')} /></label>}
      <label className="block">
        {mode === 'reset' ? 'رمز عبور تازه' : 'رمز عبور'}
        <input type="password" dir="ltr" minLength={mode === 'login' ? undefined : MIN_PASSWORD} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} {...field('password')} />
        {mode !== 'login' && <span className="block mt-1 text-xs font-normal text-gray-500 dark:text-gray-400">دست‌کم {pNum(MIN_PASSWORD)} نویسه</span>}
      </label>
      {error && <p role="alert" className="text-red-600 dark:text-red-400 font-normal">{error}</p>}
      <button type="submit" disabled={busy} className={PRIMARY}>
        {busy ? 'کمی صبر کنید...' : { login: 'ورود', register: 'ساخت حساب', reset: 'ثبت رمز تازه' }[mode]}
      </button>
      {mode === 'login' && <button type="button" onClick={onForgot} className={`${LINK} block mx-auto`}>رمز عبور را فراموش کرده‌ام</button>}
    </form>
  );
}

export function LoginScreen() {
  const { config, enter } = useAuth();
  // The account is ready but its recovery code must be noted first; nothing else is offered meanwhile.
  const [ready, setReady] = useState<SignInResult | null>(null);
  const [mode, setMode] = useState<Mode>('login');
  const [signUpWith, setSignUpWith] = useState<SignupMethod>('phone');
  const [signInWith, setSignInWith] = useState<'phone' | 'password'>('phone');

  const methods = config?.signupMethods ?? [];
  const phone = config?.phone ?? false;
  useEffect(() => {
    if (!config) return;
    if (!config.phone) setSignInWith('password');
    if (config.signupMethods.length) setSignUpWith(m => (config.signupMethods.includes(m) ? m : config.signupMethods[0]));
  }, [config]);

  if (!config) return null;
  if (ready?.recoveryCode) {
    return (
      <div className="flex flex-col items-center justify-center min-h-full space-y-6 py-6">
        <Brand size="lg" />
        <div className="w-full max-w-sm"><RecoveryCode code={ready.recoveryCode} onDone={() => enter(ready)} doneLabel="یادداشت کردم، ورود به می‌ونت" /></div>
      </div>
    );
  }
  const method = signUpWith === 'phone' ? 'email' : signUpWith;
  return (
    <div className="flex flex-col items-center justify-center min-h-full text-center space-y-5 py-6">
      <div>
        <h1 className="mb-2"><Brand size="lg" /></h1>
        <p className="text-gray-600 dark:text-gray-400 leading-relaxed">هر وقت حوصله‌ت سر رفت، یه برنامه‌ی خوب و یه همراه پیدا کن</p>
      </div>

      <div className="w-full max-w-sm space-y-4">
        {mode === 'reset' ? (
          <>
            <h2 className="font-bold text-lg text-[#4C1D95] dark:text-gray-100">رمز تازه با کد بازیابی</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
              کد بازیابی هنگام ثبت‌نام به شما نشان داده شد. اگر آن را ندارید، از «تماس با ما» پیام بدهید.
              {phone && ' اگر شماره موبایلتان به حساب وصل است، می‌توانید با پیامک وارد شوید.'}
            </p>
          </>
        ) : methods.length > 0 && (
          <Tabs label="ورود یا ثبت‌نام" value={mode} onChange={m => setMode(m as Mode)} options={[['login', 'ورود'], ['register', 'ثبت‌نام']]} />
        )}

        {mode === 'login' && phone && (
          <Tabs label="روش ورود" value={signInWith} onChange={m => setSignInWith(m as 'phone' | 'password')} options={[['phone', 'با پیامک'], ['password', 'با رمز عبور']]} />
        )}
        {mode === 'register' && methods.length > 1 && (
          <Tabs label="روش ثبت‌نام" value={signUpWith} onChange={m => setSignUpWith(m as SignupMethod)} options={methods.map(m => [m, SIGNUP_LABELS[m]])} />
        )}

        {mode === 'login' && signInWith === 'phone' && phone && <PhoneLogin signUp={methods.includes('phone')} />}
        {mode === 'register' && signUpWith === 'phone' && phone && <PhoneLogin />}
        {(mode === 'reset' || (mode === 'login' ? signInWith === 'password' : signUpWith !== 'phone')) && (
          <PasswordForm key={`${mode}-${method}`} mode={mode} method={method} onForgot={() => setMode('reset')} onNewCode={setReady} />
        )}
        {mode === 'reset' && <button onClick={() => setMode('login')} className={LINK}>بازگشت به ورود</button>}
      </div>

      <p className="text-xs text-gray-500 max-w-sm leading-relaxed">
        ورود یا ثبت‌نام به معنای پذیرش{' '}
        <a href={withBase('/terms')} onClick={(e) => { e.preventDefault(); navigate('/terms'); }} className="text-teal-600 dark:text-[#C4B5FD] font-bold inline-block py-2.5">قوانین</a> و{' '}
        <a href={withBase('/privacy')} onClick={(e) => { e.preventDefault(); navigate('/privacy'); }} className="text-teal-600 dark:text-[#C4B5FD] font-bold inline-block py-2.5">حریم خصوصی</a> می‌ونت است.
      </p>
      <button onClick={() => navigate('/')} className="text-sm text-gray-500 hover:underline px-4 py-2.5">فعلاً برنامه‌ها رو ببینم</button>
    </div>
  );
}
