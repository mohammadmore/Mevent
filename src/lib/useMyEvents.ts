import { useCallback, useEffect, useRef, useState } from 'react';
import type { Event } from '../types';
import { apiFetch, errorMessage, fetchList, showToast } from './apiClient';

export type TicketStatus = 'PENDING' | 'PAID' | 'CANCELLED' | 'REFUND_PENDING' | 'REFUNDED';

export interface TicketRow {
  tickets: { id: number; paymentId: string | null; amount: number; paymentStatus: TicketStatus; checkedInAt: string | null };
  events: Event;
}

/** The signed-in user's saved events, registrations and tickets. */
export function useMyEvents(userId: number | null) {
  const [saved, setSaved] = useState<Event[]>([]);
  const [going, setGoing] = useState<Event[]>([]);
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const pending = useRef(new Set<string>());

  const refresh = useCallback(() => {
    if (!userId) return;
    fetchList<Event>(`/api/users/${userId}/saved`).then(setSaved).catch(console.error);
    fetchList<Event>(`/api/users/${userId}/rsvped`).then(setGoing).catch(console.error);
    fetchList<TicketRow>(`/api/users/${userId}/tickets`).then(setTickets).catch(console.error);
  }, [userId]);

  useEffect(() => {
    setSaved([]);
    setGoing([]);
    setTickets([]);
    refresh();
  }, [refresh]);

  const send = (eventId: number, type: string) =>
    apiFetch('/api/interactions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId, type }),
    });

  /** Saves or registers, or undoes it. The list changes only after the server agrees. */
  const toggle = async (event: Event, type: 'SAVE' | 'RSVP') => {
    const key = `${type}-${event.id}`;
    if (pending.current.has(key)) return;
    pending.current.add(key);
    try {
      const res = await send(event.id, type);
      if (!res.ok) return showToast(await errorMessage(res, 'ثبت نشد. دوباره تلاش کنید.'), 'error');
      const { action } = await res.json();
      const added = action === 'save' || action === 'rsvp';
      const update = (list: Event[]) => [...list.filter((e) => e.id !== event.id), ...(added ? [event] : [])];
      if (type === 'SAVE') setSaved(update);
      else {
        setGoing(update);
        showToast(added ? 'حضور شما ثبت شد و رویداد به بلیت‌ها و ذخیره‌ها اضافه شد.' : 'ثبت‌نام شما لغو شد.', added ? 'success' : 'info');
      }
    } catch {
      showToast('خطا در ارتباط با سرور', 'error');
    } finally {
      pending.current.delete(key);
    }
  };

  const cancelTicket = async (ticketId: number) => {
    try {
      const res = await apiFetch(`/api/tickets/${ticketId}/cancel`, { method: 'POST' });
      if (!res.ok) return showToast(await errorMessage(res, 'بلیت پس داده نشد.'), 'error');
      showToast((await res.json()).message, 'success');
      refresh();
    } catch {
      showToast('خطا در ارتباط با سرور', 'error');
    }
  };

  const recordView = (eventId: number) => {
    // A lost view count is not worth telling the user about.
    send(eventId, 'VIEW').catch(console.error);
  };

  return { saved, going, tickets, refresh, toggle, cancelTicket, recordView };
}
