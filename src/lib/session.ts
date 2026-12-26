/** The token of an account with a password. Google accounts keep theirs in Firebase. */
const KEY = 'mevent_token';

// Kept in memory too, for browsers that block storage.
let token: string | null = null;
try {
  token = localStorage.getItem(KEY);
} catch {
  // Signed in for this visit only.
}

export const localToken = () => token;

export function setLocalToken(value: string | null) {
  token = value;
  try {
    if (value) localStorage.setItem(KEY, value);
    else localStorage.removeItem(KEY);
  } catch {
    // See above.
  }
}

type Listener = (message: string) => void;
let onEnd: Listener | null = null;

/** Called when the server says that the current sign-in is no longer good. */
export function onSessionEnd(listener: Listener) {
  onEnd = listener;
  return () => {
    if (onEnd === listener) onEnd = null;
  };
}
export const endSession = (message: string) => onEnd?.(message);
