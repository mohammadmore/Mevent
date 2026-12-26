import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from './apiClient';

export interface Notice {
  id: number;
  eventId: number | null;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
}

const REFRESH_MS = 2 * 60_000;

export function useNotifications() {
  const [items, setItems] = useState<Notice[]>([]);
  const [unread, setUnread] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const res = await apiFetch('/api/notifications');
      if (!res.ok) return;
      const { data } = await res.json();
      setItems(data.items);
      setUnread(data.unread);
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  /** The list keeps its "new" marks until it is loaded again. */
  const markRead = useCallback(async (ids: number[]) => {
    if (!ids.length) return;
    try {
      const res = await apiFetch('/api/notifications/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      });
      if (res.ok) setUnread((n) => Math.max(0, n - ids.length));
    } catch (err) {
      console.error(err);
    }
  }, []);

  return { items, unread, refresh, markRead };
}
