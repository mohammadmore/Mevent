import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import { apiFetch, showToast } from './apiClient';
import { auth, googleProvider, onAuthStateChanged, signInWithPopup, signOut } from './firebase';

interface AuthContextType {
  user: FirebaseUser | null;
  /** The user's id in our own database. Null until the account is synced. */
  dbUserId: number | null;
  loading: boolean;
  /** Signed in to Google, but our server could not be reached. */
  syncFailed: boolean;
  isLoggingIn: boolean;
  login: () => Promise<void>;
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
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [dbUserId, setDbUserId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncFailed, setSyncFailed] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const sync = useCallback(async (firebaseUser: FirebaseUser | null) => {
    setLoading(true);
    setSyncFailed(false);
    let id: number | null = null;
    if (firebaseUser) {
      try {
        const res = await apiFetch('/api/auth/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ref: referrer }),
        });
        if (!res.ok) throw new Error(`Sync failed with status ${res.status}`);
        id = (await res.json()).data.id;
      } catch (err) {
        console.error('Failed to sync user:', err);
      }
      // The account changed while we were waiting: that change has its own sync.
      if (auth.currentUser?.uid !== firebaseUser.uid) return;
    }
    setUser(firebaseUser);
    setDbUserId(id);
    setSyncFailed(!!firebaseUser && id === null);
    setLoading(false);
  }, []);

  useEffect(() => onAuthStateChanged(auth, sync), [sync]);

  const login = async () => {
    if (isLoggingIn) return;
    setIsLoggingIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === 'auth/popup-blocked') {
        showToast('پاپ‌آپ مسدود شد! لطفا پاپ‌آپ‌ها را برای این سایت مجاز کنید یا برنامه را در تب جدید باز کنید.', 'error');
      } else if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        console.error('Login failed', error);
        showToast('ورود ناموفق بود. لطفا دوباره تلاش کنید.', 'error');
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const logout = () => signOut(auth);
  const retrySync = () => void sync(auth.currentUser);

  return (
    <AuthContext.Provider value={{ user, dbUserId, loading, syncFailed, isLoggingIn, login, logout, retrySync }}>
      {children}
    </AuthContext.Provider>
  );
}
