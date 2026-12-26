import { useCallback, useEffect, useState } from 'react';
import { apiFetch, errorMessage, showToast } from '../../lib/apiClient';

/** One page of a searchable admin list. Typing waits a moment before it asks the server. */
export function usePagedList<T>(url: string) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{ data: T[]; total: number; pageSize: number }>({ data: [], total: 0, pageSize: 50 });
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ page: String(page), ...(query.trim() ? { q: query.trim() } : {}) });
        const res = await apiFetch(`${url}?${params}`);
        if (stale) return;
        if (res.ok) setResult(await res.json());
        else showToast(await errorMessage(res, 'خطا در دریافت فهرست'), 'error');
      } catch {
        if (!stale) showToast('خطا در ارتباط با سرور', 'error');
      }
    }, query ? 300 : 0);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [url, query, page, version]);

  return {
    ...result, query, page, setPage, reload,
    search: (text: string) => {
      setQuery(text);
      setPage(1);
    },
  };
}

/** Sends an admin's change. Returns the answer, or null after telling the admin what went wrong. */
export async function adminSend(method: 'PUT' | 'POST' | 'DELETE', url: string, body?: unknown): Promise<{ data?: any; message?: string } | null> {
  try {
    const res = await apiFetch(url, {
      method,
      ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
    if (res.ok) return await res.json();
    showToast(await errorMessage(res, 'انجام نشد.'), 'error');
  } catch {
    showToast('خطا در ارتباط با سرور', 'error');
  }
  return null;
}
