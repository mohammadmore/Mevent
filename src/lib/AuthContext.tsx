import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { apiFetch, errorMessage, showToast } from './apiClient';
import { auth, googleProvider, onAuthStateChanged, signInWithPopup, signOut } from './firebase';
import type { SignupMethod } from './identifiers';
import { localToken, onSessionEnd, setLocalToken } from './session';

/** How an account with a password signs in. Null for a Google account. */
export type SignIn = { method: SignupMethod; identifier: string } | null;

interface AuthContextType {
  signedIn: boolean;
  /** The user's id in our own database. Null until the account is loaded. */
  dbUserId: number | null;
  signIn: SignIn;
  loading: boolean;
  /** Signed in, but our server could not be reached. */
  syncFailed: boolean;
  /** Why the last sign-in ended or was refused. */
  notice: string | null;
  isLoggingIn: boolean;
  loginWithGoogle: () => Promise<void>;
  /** Continues with the token that the server gave for a password. */
  enter: (token: string) => void;
  logout: () => Promise<void>;
  retrySync: () => void;
}

// An invitation link looks like /?ref=12. The server rewards that user if this account is new.
const referrer = new URLSearchParams(window.location.search).get('ref') ?? undefined;

const AuthContext = createContext<AuthContextType | null>(null);

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [signedIn, setSignedIn] = useState(false);
  const [dbUserId, setDbUserId] = useState<number | null>(null);
  const [signIn, setSignIn] = useState<SignIn>(null);
  const [loading, setLoading] = useState(true);
  const [syncFailed, setSyncFailed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const latest = useRef(0);

  const sync = useCallback(async () => {
    // The account can change while we wait: that change has its own sync.
    const run = ++latest.current;
    const isLocal = !!localToken();
    let id: number | null = null;
    let method: SignIn = null;
    let refused: string | null = null;
    if (isLocal || auth.currentUser) {
      setLoading(true);
      setSyncFailed(false);
      try {
        const res = isLocal
          ? await apiFetch('/api/auth/me')
          : await apiFetch('/api/auth/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ref: referrer }),
          });
        if (run !== latest.current) return;
        if (res.ok) {
          const { data } = await res.json();
          id = isLocal ? data.user.id : data.id;
          method = isLocal ? data.signIn : null;
        } else if ([400, 401, 403].includes(res.status)) {
          refused = await errorMessage(res, 'ورود به این حساب ممکن نیست.');
        }
      } catch (err) {
        console.error('Failed to load the account:', err);
      }
      if (run !== latest.current) return;
      if (refused) {
        // Trying again would give the same answer.
        setLocalToken(null);
        setNotice(refused);
        if (auth.currentUser) return void signOut(auth);
      }
    }
    const active = !refused && (!!localToken() || !!auth.currentUser);
    setSignedIn(active);
    setDbUserId(id);
    setSignIn(method);
    setSyncFailed(active && id === null);
    setLoading(false);
  }, []);

  useEffect(() => onAuthStateChanged(auth, () => void sync()), [sync]);
  useEffect(() => onSessionEnd((message) => {
    setLocalToken(null);
    setNotice(message);
    if (auth.currentUser) void signOut(auth);
    else void sync();
  }), [sync]);

  const loginWithGoogle = async () => {
    if (isLoggingIn) return;
    setIsLoggingIn(true);
    setNotice(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === 'auth/popup-blocked') {
        showToast('پاپ‌آپ مسدود شد! لطفا پاپ‌آپ‌ها را برای این سایت مجاز کنید یا برنامه را در تب جدید باز کنید.', 'error');
      } else if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        console.error('Login failed', error);
        showToast('ورود با گوگل ناموفق بود. می‌توانید با رمز عبور وارد شوید.', 'error');
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const enter = (token: string) => {
    setNotice(null);
    setLocalToken(token);
    void sync();
  };

  const logout = async () => {
    setNotice(null);
    if (localToken()) {
      // The token is forgotten here even when the server cannot be reached.
      await apiFetch('/api/auth/logout', { method: 'POST' }).catch(console.error);
      setLocalToken(null);
    }
    if (auth.currentUser) await signOut(auth);
    else await sync();
  };

  return (
    <AuthContext.Provider value={{
      signedIn, dbUserId, signIn, loading, syncFailed, notice, isLoggingIn, loginWithGoogle, enter, logout, retrySync: () => void sync(),
    }}>
      {children}
    </AuthContext.Provider>
  );
}
