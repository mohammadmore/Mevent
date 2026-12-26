import { useEffect } from 'react';
import { Bell, Calendar, Info } from 'lucide-react';
import type { Event } from '../types';
import { formatEventDate } from '../lib/format';
import type { Notice } from '../lib/useNotifications';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Events the user registered for that start within a week, soonest first. */
export function upcomingReminders(going: Event[], now = Date.now()): Event[] {
  const startOf = (e: Event) => (e.startTime ? new Date(e.startTime).getTime() : NaN);
  return going
    .filter((e) => startOf(e) > now && startOf(e) <= now + WEEK_MS)
    .sort((a, b) => startOf(a) - startOf(b));
}

interface NotificationsScreenProps {
  reminders: Event[];
  notices: Notice[];
  onRead: (ids: number[]) => void;
  onOpen: (event: Event) => void;
  onOpenId: (eventId: number) => void;
}

export function NotificationsScreen({ reminders, notices, onRead, onOpen, onOpenId }: NotificationsScreenProps) {
  useEffect(() => {
    onRead(notices.filter((n) => !n.readAt).map((n) => n.id));
  }, [notices, onRead]);

  return (
    <div className="bg-white/90 dark:bg-surface rounded-2xl p-6 shadow-sm border border-gray-200 dark:border-white/10 max-w-2xl mx-auto w-full">
      <h2 className="text-xl font-bold text-olive dark:text-gray-100 mb-6 flex items-center gap-2">
        <Bell className="w-6 h-6 text-teal-600 dark:text-accent" />
        اعلانات شما
      </h2>
      {reminders.length === 0 && notices.length === 0 && (
        <p className="text-center text-gray-600 dark:text-gray-400 py-10">
          اعلانی ندارید. یک هفته پیش از شروع رویدادهایی که ثبت‌نام کرده‌اید، اینجا یادآوری می‌کنیم.
        </p>
      )}
      <div className="space-y-4">
        {reminders.map((event) => (
          <button
            key={event.id}
            onClick={() => onOpen(event)}
            className="w-full text-right bg-teal-600/10 dark:bg-accent/10 border border-teal-600/20 dark:border-accent/20 p-4 rounded-xl flex gap-4"
          >
            <span className="w-10 h-10 bg-teal-600/20 dark:bg-accent/20 text-teal-600 dark:text-accent rounded-full flex items-center justify-center shrink-0">
              <Calendar className="w-5 h-5" />
            </span>
            <span>
              <span className="block font-bold text-gray-900 dark:text-white text-sm mb-1">«{event.title}» نزدیک است</span>
              <span className="block text-xs text-gray-700 dark:text-gray-300 leading-relaxed">{formatEventDate(event.startTime)}</span>
            </span>
          </button>
        ))}
        {notices.map((notice) => (
          <button
            key={notice.id}
            disabled={!notice.eventId}
            onClick={() => notice.eventId && onOpenId(notice.eventId)}
            className={`w-full text-right border p-4 rounded-xl flex gap-4 ${notice.readAt ? 'border-gray-200 dark:border-white/10' : 'bg-blue-500/10 border-blue-500/30'}`}
          >
            <span className="w-10 h-10 bg-gray-100 dark:bg-white/10 text-gray-600 dark:text-gray-300 rounded-full flex items-center justify-center shrink-0">
              <Info className="w-5 h-5" />
            </span>
            <span className="min-w-0">
              <span className="block font-bold text-gray-900 dark:text-white text-sm mb-1">{notice.title}</span>
              <span className="block text-sm text-gray-700 dark:text-gray-300 leading-relaxed">{notice.body}</span>
              <span className="block text-xs text-gray-500 dark:text-gray-400 mt-1">{formatEventDate(notice.createdAt)}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
