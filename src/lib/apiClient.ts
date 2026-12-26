import { auth } from './firebase';
import { endSession, localToken } from './session';

export type NoticeType = 'success' | 'error' | 'info' | 'warning';
type NoticeListener = (notice: { text: string; type: NoticeType }) => void;
const listeners = new Set<NoticeListener>();

export function subscribeToToasts(listener: NoticeListener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Shows an app-wide notice from anywhere, inside or outside a component. */
export function showToast(text: string, type: NoticeType = 'info') {
  listeners.forEach((listener) => listener({ text, type }));
}

const RETRIES = 2;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * `fetch` for our own API. Adds the signed-in user's token and retries reads
 * that fail because of the network or the server. Writes are never retried:
 * the first attempt may have gone through.
 */
export async function apiFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  let token = localToken();
  if (!token) {
    await auth.authStateReady();
    token = await auth.currentUser?.getIdToken() ?? null;
  }
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const canRetry = !init.method || init.method === 'GET';
  for (let attempt = 0; ; attempt++) {
    const lastAttempt = !canRetry || attempt >= RETRIES;
    try {
      const response = await fetch(url, { ...init, headers });
      if (response.status === 429) {
        showToast('تعداد درخواست‌های شما بیش از حد مجاز است. لطفا چند ثانیه صبر کنید.', 'warning');
      }
      if (token && (response.status === 401 || response.status === 403)) {
        const body = await response.clone().json().catch(() => null);
        // Not for a request that was sent before the user signed in again.
        if (body?.code === 'SESSION_ENDED' && token === (localToken() ?? token)) endSession(body.error);
      }
      if (response.status < 500 || lastAttempt) return response;
    } catch (err) {
      if (lastAttempt) throw err;
    }
    await wait(800 * (attempt + 1));
  }
}

/** The server's own error message, or `fallback` when there is none. */
export async function errorMessage(response: Response, fallback: string): Promise<string> {
  const body = await response.json().catch(() => null);
  return typeof body?.error === 'string' ? body.error : fallback;
}

/** Loads a list and never returns anything but an array, whatever the server answers. */
export async function fetchList<T>(url: string): Promise<T[]> {
  const response = await apiFetch(url);
  if (!response.ok) throw new Error(await errorMessage(response, `Request failed: ${url}`));
  const body = await response.json();
  const list = Array.isArray(body) ? body : body?.data;
  return Array.isArray(list) ? list : [];
}

/** Uploads an image and returns its URL. Throws an error with a message for the user. */
export async function uploadImage(file: File): Promise<string> {
  const form = new FormData();
  form.append('file', file);
  const response = await apiFetch('/api/upload', { method: 'POST', body: form });
  if (!response.ok) throw new Error(await errorMessage(response, 'بارگذاری تصویر ناموفق بود'));
  return (await response.json()).url;
}
