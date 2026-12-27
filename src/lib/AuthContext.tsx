import { createContext, useContext, useEffect, useState, useCallback, ReactNode } from 'react';
import { clearCachedUserData, disablePush } from './pwa';
import { api, showToast } from './apiClient';
import type { SignupMethod } from './identifiers';

// Sign-in is an SMS code or a password. The server sets an httpOnly session cookie that
// the browser sends with every request; nothing here talks to an outside identity service.

export interface AuthConfig { phone: boolean; signupMethods: SignupMethod[]; codeLength: number; resendSeconds: number }

interface SignedInUser { id: number }

export interface PasswordForm { identifier: string; password: string; method?: SignupMethod; name?: string; recoveryCode?: string }
export interface SignInResult { data: any; created: boolean; recoveryCode?: string }

interface AuthContextType {
  user: SignedInUser | null;
  dbUserId: number | null;
  loading: boolean;
  config: AuthConfig | null;
  requestCode: (phone: string) => Promise<{ phone: string; resendIn: number; devCode?: string }>;
  verifyCode: (phone: string, code: string) => Promise<{ created: boolean }>;
  /** Signs in, signs up or resets a password on the server; call enter() with the answer to open the app. */
  passwordAuth: (action: 'login' | 'register' | 'reset', form: PasswordForm) => Promise<SignInResult>;
  enter: (result: SignInResult) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  dbUserId: null,
  loading: true,
  config: null,
  requestCode: async () => { throw new Error('not ready'); },
  verifyCode: async () => { throw new Error('not ready'); },
  passwordAuth: async () => { throw new Error('not ready'); },
  enter: () => {},
  logout: async () => {},
});
export const useAuth = () => useContext(AuthContext);

const INVITE_KEY = 'mevent_invite_code';

/** Remembers an invite code from /invite/:code until the visitor signs up. */
export function rememberInviteCode(code: string) {
  try { localStorage.setItem(INVITE_KEY, code.toUpperCase()); } catch {}
}

function peekInviteCode(): string | undefined {
  try { return localStorage.getItem(INVITE_KEY) || undefined; } catch { return undefined; }
}

function forgetInviteCode() {
  try { localStorage.removeItem(INVITE_KEY); } catch {}
}

/** After signing in: a new account was linked to the inviter by the server; a member becomes their friend here. */
function settleInvite(created: boolean) {
  const code = peekInviteCode();
  forgetInviteCode();
  if (code && !created) {
    api<{ message: string }>('/api/friends/by-code', { body: { code }, silent: true }).then(r => showToast(r.message, 'success')).catch(() => {});
  }
}

const LAST_USER_KEY = 'mevent_last_user';
type LastUser = { id: number };
const rememberUser = (u: LastUser) => { try { localStorage.setItem(LAST_USER_KEY, JSON.stringify(u)); } catch {} };
const forgetUser = () => { try { localStorage.removeItem(LAST_USER_KEY); } catch {} };
function lastUser(): LastUser | null {
  try {
    const u = JSON.parse(localStorage.getItem(LAST_USER_KEY) || 'null');
    return u && Number.isInteger(u.id) ? u : null;
  } catch { return null; }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SignedInUser | null>(null);
  const [dbUserId, setDbUserId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<AuthConfig | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [cfg, me] = await Promise.all([
        api<{ data: AuthConfig }>('/api/auth/config', { silent: true }).then(d => d.data).catch(() => ({ phone: true, signupMethods: ['phone'] as SignupMethod[], codeLength: 6, resendSeconds: 60 })),
        api<{ data: any; via: string | null }>('/api/auth/me', { silent: true })
          .catch((err) => ({ data: null, via: null, unreachable: !err?.status || err.status >= 500 || err.status === 429, failed: true })),
      ]);
      if (cancelled) return;
      setConfig(cfg);
      // No connection (or too many requests just now): carry on as the person who was signed in here last time.
      const offlineUser = (me as any).unreachable ? lastUser() : null;
      if (offlineUser) {
        setUser({ id: offlineUser.id });
        setDbUserId(offlineUser.id);
      } else if (me.data) {
        setUser({ id: me.data.id });
        setDbUserId(me.data.id);
        rememberUser({ id: me.data.id });
      } else {
        // The server says nobody is signed in: a session that ended leaves nothing of its owner here.
        if (lastUser() && !(me as any).failed) { clearCachedUserData(); disablePush().catch(() => {}); }
        if (!(me as any).failed) forgetUser();
      }
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, []);

  const requestCode = useCallback(async (phone: string) => {
    return api<any>('/api/auth/otp/request', { body: { phone } });
  }, []);

  const enter = useCallback((res: SignInResult) => {
    setUser({ id: res.data.id });
    setDbUserId(res.data.id);
    rememberUser({ id: res.data.id });
  }, []);

  const verifyCode = useCallback(async (phone: string, code: string) => {
    const res = await api<any>('/api/auth/otp/verify', { body: { phone, code, inviteCode: peekInviteCode() }, silent: true });
    settleInvite(res.created);
    if (res.created && res.data.points > 0) showToast('به می‌ونت خوش آمدید! امتیاز هدیه دعوت به حساب شما اضافه شد.', 'success');
    enter(res);
    return { created: Boolean(res.created) };
  }, [enter]);

  const passwordAuth = useCallback(async (action: 'login' | 'register' | 'reset', form: PasswordForm) => {
    const res = await api<SignInResult>(`/api/auth/${action}`, { body: { ...form, inviteCode: action === 'register' ? peekInviteCode() : undefined }, silent: true });
    settleInvite(res.created);
    return res;
  }, []);

  const logout = useCallback(async () => {
    // While still signed in: this device must not go on showing this person's notifications.
    await disablePush().catch(() => {});
    clearCachedUserData();
    forgetUser();
    await api('/api/auth/logout', { body: {}, silent: true }).catch(() => {});
    setUser(null);
    setDbUserId(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, dbUserId, loading, config, requestCode, verifyCode, passwordAuth, enter, logout }}>
      {children}
    </AuthContext.Provider>
  );
}
