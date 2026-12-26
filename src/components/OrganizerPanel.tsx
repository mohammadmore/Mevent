import { apiFetch, errorMessage, showToast } from '../lib/apiClient';
import { attendeesCsv, type Attendee } from '../lib/attendees';
import { eventTimeLabel, formatEventDate } from '../lib/format';
import { useDismiss } from '../lib/useDismiss';
import { StatusBadge } from './admin/ui';
import React, { useState, useEffect } from 'react';
import { Event } from '../types';
import { Calendar, CalendarX, LogOut, Users, BarChart3, Edit, Trash2, Eye, Bookmark, CheckCircle, Ticket, Activity, QrCode, Power, X } from 'lucide-react';
import EventForm from './EventForm';
import PlaceForm from './PlaceForm';
import ChainForm from './ChainForm';

interface OrganizerPanelProps {
  userId: number;
}

export default function OrganizerPanel({ userId }: OrganizerPanelProps) {
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedEventId, setSelectedEventId] = useState<number | null>(null);
  const [stats, setStats] = useState<any>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [attendees, setAttendees] = useState<Attendee[]>([]);
  const [refunds, setRefunds] = useState<Attendee[]>([]);
  const [ticketCode, setTicketCode] = useState('');
  const [checkResult, setCheckResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const [editingEvent, setEditingEvent] = useState<Event | null>(null);
  const [createMode, setCreateMode] = useState<'EVENT' | 'PLACE' | 'CHAIN' | null>(null);
  const [showCreateMenu, setShowCreateMenu] = useState(false);

  useDismiss(() => setShowScanner(false), showScanner);
  useDismiss(() => setCreateMode(null), !!createMode, { escape: false });
  useDismiss(() => setEditingEvent(null), !!editingEvent, { escape: false });

  useEffect(() => {
    fetchEvents();
  }, [userId]);

  const cancelEvent = async (event: Event) => {
    if (!confirm(`«${event.title}» لغو شود؟ به همه شرکت‌کنندگان خبر داده می‌شود و باید مبلغ بلیت‌ها را برگردانید.`)) return;
    await toggleStatus(event.id, 'CANCELLED');
    if (selectedEventId === event.id) {
      fetchStats(event.id);
      void loadAttendees();
    }
  };

  const leaveEvent = async (event: Event) => {
    if (!confirm(`از همکاری در «${event.title}» خارج شوید؟`)) return;
    try {
      const res = await apiFetch(`/api/events/${event.id}/co-organizers/me`, { method: 'DELETE' });
      if (!res.ok) return showToast(await errorMessage(res, 'انجام نشد.'), 'error');
      if (selectedEventId === event.id) setSelectedEventId(null);
      fetchEvents();
    } catch {
      showToast('خطا در ارتباط با سرور', 'error');
    }
  };

  const toggleStatus = async (id: number, status: string) => {
    try {
      const res = await apiFetch(`/api/events/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status })
      });
      if (res.ok) {
        fetchEvents();
        showToast(`وضعیت رویداد به ${{ PUBLISHED: 'منتشر شده', DRAFT: 'پیش‌نویس', CANCELLED: 'لغو شده' }[status]} تغییر یافت`, 'success');
      } else {
        showToast(await errorMessage(res, 'خطا در تغییر وضعیت رویداد'), 'error');
      }
    } catch (e) {
      console.error(e);
    }
  };

  const deleteEvent = async (id: number) => {
    if (!confirm('آیا از حذف این رویداد مطمئن هستید؟')) return;
    try {
      const res = await apiFetch(`/api/events/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setEvents(prev => prev.filter(e => e.id !== id));
        if (selectedEventId === id) setSelectedEventId(null);
        showToast('رویداد با موفقیت حذف شد', 'info');
      } else {
        showToast(await errorMessage(res, 'خطا در حذف رویداد'), 'error');
      }
    } catch (e) {
      console.error(e);
    }
  };

  const fetchEvents = async () => {
    setLoading(true);
    try {
      const res = await apiFetch(`/api/organizer/events?userId=${userId}`);
      if (res.ok) {
        const data = await res.json();
        setEvents(data.data);
      }
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedEventId) {
      setAttendees([]);
      setRefunds([]);
      fetchStats(selectedEventId);
      void loadAttendees();
    }
  }, [selectedEventId]);

  const loadAttendees = async (): Promise<Attendee[] | null> => {
    try {
      const res = await apiFetch(`/api/organizer/events/${selectedEventId}/attendees`);
      if (!res.ok) throw new Error(await errorMessage(res, 'خطا در دریافت شرکت‌کنندگان'));
      const body = await res.json();
      setAttendees(body.data);
      setRefunds(body.refunds);
      return body.data;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'خطا در دریافت شرکت‌کنندگان', 'error');
      return null;
    }
  };

  const checkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setChecking(true);
    try {
      const res = await apiFetch(`/api/organizer/events/${selectedEventId}/check-in`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: ticketCode.trim() }),
      });
      if (!res.ok) return setCheckResult({ ok: false, text: await errorMessage(res, 'ثبت نشد. دوباره تلاش کنید.') });
      const { data } = await res.json();
      setCheckResult(data.alreadyUsed
        ? { ok: false, text: `این بلیت پیش‌تر استفاده شده است — ${data.name}، ${formatEventDate(data.checkedInAt)}` }
        : { ok: true, text: `ورود ثبت شد — ${data.name}` });
      setTicketCode('');
      void loadAttendees();
    } catch {
      setCheckResult({ ok: false, text: 'ارتباط با سرور برقرار نشد؛ ورود ثبت نشد.' });
    } finally {
      setChecking(false);
    }
  };

  const markRefunded = async (ticketId: number) => {
    if (!confirm('مبلغ این بلیت را به خریدار برگردانده‌اید؟ به او خبر داده می‌شود.')) return;
    try {
      const res = await apiFetch(`/api/organizer/tickets/${ticketId}/refunded`, { method: 'POST' });
      if (!res.ok) return showToast(await errorMessage(res, 'ثبت نشد.'), 'error');
      void loadAttendees();
    } catch {
      showToast('خطا در ارتباط با سرور', 'error');
    }
  };

  const exportAttendees = async () => {
    const list = await loadAttendees();
    if (!list) return;
    if (list.length === 0) return showToast('هنوز کسی ثبت‌نام نکرده است.', 'info');
    const url = URL.createObjectURL(new Blob([attendeesCsv(list, stats?.currency)], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `attendees-${selectedEventId}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const fetchStats = async (id: number) => {
    setStats(null);
    setStatsLoading(true);
    try {
      const res = await apiFetch(`/api/organizer/events/${id}/stats`);
      if (res.ok) {
        const data = await res.json();
        setStats(data.data);
      }
    } catch (error) {
      console.error(error);
    } finally {
      setStatsLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <div className="w-8 h-8 border-4 border-teal-600 dark:border-accent border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {showScanner && (
        <div role="dialog" aria-modal="true" aria-label="بررسی بلیت" className="fixed inset-0 z-[100] bg-black/80 flex items-center justify-center p-4">
          <form onSubmit={checkIn} className="bg-white dark:bg-surface rounded-2xl w-full max-w-sm p-6 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-olive dark:text-gray-100">بررسی بلیت</h3>
              <button aria-label="بستن" onClick={() => setShowScanner(false)} className="text-gray-500 dark:text-gray-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <label className="block text-sm text-gray-600 dark:text-gray-400">
              کد پیگیری بلیت را وارد کنید
              <input
                autoFocus
                dir="ltr"
                value={ticketCode}
                onChange={(e) => setTicketCode(e.target.value)}
                className="mt-2 w-full bg-gray-100 dark:bg-surface-2 border border-gray-300 dark:border-white/20 rounded-xl px-4 py-3 text-sm text-gray-900 dark:text-gray-100"
              />
            </label>
            <button type="submit" disabled={checking || !ticketCode.trim()} className="w-full py-3 rounded-xl font-bold bg-teal-600 dark:bg-accent text-white dark:text-black disabled:opacity-60">
              ثبت ورود
            </button>
            {checkResult && (
              <p role="status" className={`text-sm font-bold ${checkResult.ok ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>{checkResult.text}</p>
            )}
            <p className="text-xs text-gray-600 dark:text-gray-400">
              {attendees.filter((a) => a.checkedInAt).length.toLocaleString('fa-IR')} از {attendees.filter((a) => a.code).length.toLocaleString('fa-IR')} بلیت وارد شده‌اند.
            </p>
          </form>
        </div>
      )}
      <div className="flex items-center justify-between border-b border-gray-200 dark:border-white/10 pb-4">
        <div>
          <div className="flex gap-2">
            <div className="relative">
              <button onClick={() => setShowCreateMenu(!showCreateMenu)} className="bg-teal-600 dark:bg-accent text-white dark:text-black px-4 py-2 rounded-xl text-sm font-bold shadow-md hover:bg-teal-700 dark:hover:bg-accent-hover">
                ایجاد جدید +
              </button>
              {showCreateMenu && (
                <div className="absolute top-12 right-0 w-64 bg-white dark:bg-surface-2 rounded-xl shadow-xl border border-gray-200 dark:border-white/10 z-50 overflow-hidden">
                  <div className="p-2 cursor-pointer hover:bg-gray-100 dark:hover:bg-white/5 transition-colors border-b border-gray-100 dark:border-white/5" onClick={() => { setCreateMode('PLACE'); setShowCreateMenu(false); }}>
                    <h4 className="font-bold text-sm text-gray-800 dark:text-gray-100">افزودن پاتوق</h4>
                    <p className="text-xs text-gray-500 mt-1">کسب‌وکار یا مکانی با ساعات کاری مشخص دارید؟ (مثل کافه، موزه)</p>
                  </div>
                  <div className="p-2 cursor-pointer hover:bg-gray-100 dark:hover:bg-white/5 transition-colors border-b border-gray-100 dark:border-white/5" onClick={() => { setCreateMode('EVENT'); setShowCreateMenu(false); }}>
                    <h4 className="font-bold text-sm text-gray-800 dark:text-gray-100">افزودن رویداد</h4>
                    <p className="text-xs text-gray-500 mt-1">برنامه خاصی با تاریخ و ساعت شروع و پایان دارید؟</p>
                  </div>
                  <div className="p-2 cursor-pointer hover:bg-gray-100 dark:hover:bg-white/5 transition-colors" onClick={() => { setCreateMode('CHAIN'); setShowCreateMenu(false); }}>
                    <h4 className="font-bold text-sm text-gray-800 dark:text-gray-100">ساخت زنجیره</h4>
                    <p className="text-xs text-gray-500 mt-1">چندین رویداد مرتبط دارید که می‌خواهید در یک قالب نمایش داده شوند؟</p>
                  </div>
                </div>
              )}
            </div>
          </div>
          <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
            <Activity className="w-5 h-5 text-teal-600 dark:text-accent" />
            داشبورد برگزارکننده
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">مدیریت رویدادها و مشاهده آمار</p>
        </div>
      </div>

      
      {createMode && (
        <div className="bg-white/90 dark:bg-surface rounded-2xl p-6 shadow-sm border border-gray-200 dark:border-white/10 w-full relative">
          <button aria-label="بستن" 
            onClick={() => setCreateMode(null)}
            className="absolute top-4 left-4 p-2 bg-white/5 text-gray-600 dark:text-gray-300 hover:bg-white/10 rounded-full"
          >
            <X className="w-5 h-5" />
          </button>
          <h3 className="font-bold text-lg mb-4 text-olive dark:text-gray-100">
            {createMode === 'PLACE' ? 'افزودن پاتوق جدید' : createMode === 'CHAIN' ? 'ساخت زنجیره جدید' : 'ایجاد رویداد جدید'}
          </h3>
          {createMode === 'EVENT' && <EventForm onSuccess={() => { setCreateMode(null); fetchEvents(); }} />}
          {createMode === 'PLACE' && <PlaceForm onSuccess={() => { setCreateMode(null); }} />}
          {createMode === 'CHAIN' && <ChainForm onSuccess={() => { setCreateMode(null); }} />}
        </div>
      )}

      {editingEvent ? (
        <div className="bg-white/90 dark:bg-surface rounded-2xl p-6 shadow-sm border border-gray-200 dark:border-white/10 w-full relative">
          <button aria-label="بستن" 
            onClick={() => setEditingEvent(null)}
            className="absolute top-4 left-4 p-2 bg-white/5 text-gray-600 dark:text-gray-300 hover:bg-white/10 rounded-full"
          >
            <X className="w-5 h-5" />
          </button>
          <h3 className="font-bold text-lg mb-4 text-olive dark:text-gray-100">ویرایش رویداد: {editingEvent.title}</h3>
          <EventForm 
            initialData={editingEvent} 
            onSuccess={() => {
              setEditingEvent(null);
              fetchEvents();
            }} 
          />
        </div>
      ) : events.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 bg-gray-100 dark:bg-surface-2 rounded-2xl border border-dashed border-gray-300 dark:border-white/20">
          <Calendar className="w-12 h-12 text-gray-600 dark:text-gray-300 mb-4" />
          <p className="text-gray-500 dark:text-gray-400 font-medium">شما هنوز رویدادی ایجاد نکرده‌اید.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Events List */}
          <div className="lg:col-span-1 space-y-4">
            <h3 className="font-bold text-gray-900 dark:text-gray-100 mb-3">رویدادهای من</h3>
            <div className="space-y-3">
              {(events || []).map((event) => (
                <div 
                  key={event.id}
                  onClick={() => setSelectedEventId(event.id)}
                  className={`relative overflow-hidden p-4 rounded-xl border cursor-pointer transition-all ${selectedEventId === event.id ? 'border-teal-600 dark:border-accent bg-teal-600/10 dark:bg-accent/10 shadow-sm' : 'border-gray-300 dark:border-white/20 bg-white/90 dark:bg-surface hover:border-teal-600/50 dark:hover:border-accent/50 hover:shadow-sm'}`}
                >
                  <div className="relative z-10">
                  <h4 className="font-bold text-gray-900 dark:text-gray-100 text-sm mb-1">{event.title}</h4>
                  <div className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400 mb-3">
                    <Calendar className="w-3.5 h-3.5 text-gray-600 dark:text-gray-400" />
                    {eventTimeLabel(event)}
                  </div>
                  <div className="flex items-center justify-between text-xs border-t border-gray-200 dark:border-white/10/60 pt-3">
                    <div className="flex items-center gap-2 text-gray-700 dark:text-gray-300">
                      <StatusBadge status={event.status} />
                      {event.organizerId !== userId && <span>همکار</span>}
                    </div>
                    <div className="flex gap-1">
                      <button aria-label="ویرایش" 
                        onClick={(e) => { e.stopPropagation(); setEditingEvent(event); }}
                        className="p-1.5 rounded-lg bg-white/5 text-gray-600 dark:text-gray-300 hover:bg-white/10" title="ویرایش"
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </button>
                      {event.organizerId !== userId ? (
                        <button aria-label="خروج از همکاری" title="خروج از همکاری" onClick={(e) => { e.stopPropagation(); leaveEvent(event); }} className="p-1.5 rounded-lg bg-red-500/10 text-red-600 dark:text-red-400">
                          <LogOut className="w-3.5 h-3.5" />
                        </button>
                      ) : (<>
                      {event.status === 'PUBLISHED' && (
                        <button aria-label="لغو رویداد" title="لغو رویداد" onClick={(e) => { e.stopPropagation(); cancelEvent(event); }} className="p-1.5 rounded-lg bg-red-500/10 text-red-600 dark:text-red-400">
                          <CalendarX className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {event.status !== 'CANCELLED' && <button aria-label="تغییر وضعیت انتشار" 
                        onClick={(e) => { e.stopPropagation(); toggleStatus(event.id, event.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED'); }}
                        className={`p-1.5 rounded-lg ${event.status === 'PUBLISHED' ? 'bg-green-500/20 text-green-500' : 'bg-white/10 text-gray-700 dark:text-gray-300'}`} title="تغییر وضعیت (انتشار/پیش‌نویس)"
                      >
                        <Power className="w-3.5 h-3.5" />
                      </button>}
                      <button aria-label="حذف" 
                        onClick={(e) => { e.stopPropagation(); deleteEvent(event.id); }}
                        className="p-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100" title="حذف"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      </>)}
                    </div>
                  </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Stats Panel */}
          <div className="lg:col-span-2">
            {selectedEventId ? (
              <div className="bg-white/90 dark:bg-surface rounded-2xl border border-gray-300 dark:border-white/20 p-6 shadow-sm">
                <h3 className="font-bold text-gray-900 dark:text-gray-100 mb-6 flex items-center gap-2">
                  <BarChart3 className="w-5 h-5 text-teal-600 dark:text-accent" />
                  آمار رویداد
                </h3>
                
                {statsLoading ? (
                  <div className="flex justify-center py-10">
                    <div className="w-6 h-6 border-2 border-teal-600 dark:border-accent border-t-transparent rounded-full animate-spin"></div>
                  </div>
                ) : stats ? (
                  <div className="space-y-6">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                      <div className="bg-teal-600/10 dark:bg-accent/10 rounded-xl p-4 flex flex-col items-center justify-center border border-teal-600/20 dark:border-accent/20">
                        <Ticket className="w-6 h-6 text-teal-600 dark:text-accent mb-2" />
                        <span className="text-2xl font-bold text-gray-900 dark:text-white">{stats.ticketsSold}</span>
                        <span className="text-xs text-teal-600 dark:text-accent mt-1">بلیت فروخته شده</span>
                      </div>
                      <div className="bg-green-50 rounded-xl p-4 flex flex-col items-center justify-center border border-green-100">
                        <CheckCircle className="w-6 h-6 text-green-600 mb-2" />
                        <span className="text-2xl font-bold text-green-900">{stats.rsvps}</span>
                        <span className="text-xs text-green-600 mt-1">ثبت‌نام</span>
                      </div>
                      <div className="bg-blue-50 rounded-xl p-4 flex flex-col items-center justify-center border border-blue-100">
                        <Bookmark className="w-6 h-6 text-blue-600 mb-2" />
                        <span className="text-2xl font-bold text-blue-900">{stats.saves}</span>
                        <span className="text-xs text-blue-600 mt-1">نشان شده</span>
                      </div>
                      <div className="bg-orange-50 rounded-xl p-4 flex flex-col items-center justify-center border border-orange-100">
                        <Eye className="w-6 h-6 text-orange-600 mb-2" />
                        <span className="text-2xl font-bold text-orange-900">{stats.views}</span>
                        <span className="text-xs text-orange-600 mt-1">بازدیدها</span>
                      </div>
                    </div>
                    
                    <div className="bg-emerald-50 rounded-xl p-6 border border-emerald-100 flex items-center justify-between">
                      <div>
                        <p className="text-sm text-emerald-700 font-medium mb-1">مجموع درآمد</p>
                        <p className="text-3xl font-bold text-emerald-600">{stats.revenue.toLocaleString('fa-IR')} <span className="text-lg">{stats.currency === 'IRT' ? 'تومان' : stats.currency}</span></p>
                      </div>
                      <div className="w-12 h-12 bg-white/90 dark:bg-surface rounded-full flex items-center justify-center shadow-sm text-emerald-600">
                        <Activity className="w-6 h-6" />
                      </div>
                    </div>

                    <div className="border-t border-gray-200 dark:border-white/10 pt-6">
                      <h4 className="font-bold text-gray-900 dark:text-gray-100 mb-4 flex items-center gap-2">
                        <Users className="w-4 h-4 text-gray-600 dark:text-gray-400" />
                        مدیریت شرکت‌کنندگان
                      </h4>
                      <div className="flex gap-3">
                        <button onClick={exportAttendees} className="flex-1 bg-white/90 dark:bg-surface border border-gray-300 dark:border-white/20 text-gray-700 dark:text-gray-300 py-2.5 rounded-xl text-sm font-medium hover:bg-gray-100 dark:hover:bg-surface-2">
                          خروجی اکسل (CSV)
                        </button>
                        <button onClick={() => { setTicketCode(''); setCheckResult(null); setShowScanner(true); }} className="flex-1 bg-teal-600 dark:bg-accent text-white dark:text-black py-2.5 rounded-xl text-sm font-medium hover:bg-teal-700 dark:hover:bg-accent-hover shadow-md flex items-center justify-center gap-2">
                          <QrCode className="w-4 h-4" /> بررسی بلیت
                        </button>
                      </div>
                    </div>

                    {refunds.length > 0 && (
                      <div className="border-t border-gray-200 dark:border-white/10 pt-6">
                        <h4 className="font-bold text-gray-900 dark:text-gray-100 mb-1">در نوبت بازپرداخت</h4>
                        <p className="text-xs text-gray-600 dark:text-gray-400 mb-3">مبلغ را بیرون از برنامه برگردانید و بعد ثبت کنید.</p>
                        <ul className="space-y-2">
                          {refunds.map((t) => (
                            <li key={t.ticketId} className="flex items-center justify-between gap-3 p-3 rounded-xl bg-gray-100 dark:bg-surface-2 text-sm">
                              <span>{t.name} — {t.amount.toLocaleString('fa-IR')} {stats.currency === 'IRT' ? 'تومان' : stats.currency}</span>
                              <button onClick={() => markRefunded(t.ticketId!)} className="font-bold text-teal-700 dark:text-accent">برگردانده شد</button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-gray-500 dark:text-gray-400 text-center py-4">خطا در دریافت آمار.</p>
                )}
              </div>
            ) : (
              <div className="h-full flex flex-col items-center justify-center bg-gray-100 dark:bg-surface-2 rounded-2xl border border-dashed border-gray-300 dark:border-white/20 py-20">
                <BarChart3 className="w-12 h-12 text-gray-600 dark:text-gray-300 mb-4" />
                <p className="text-gray-500 dark:text-gray-400 font-medium">یک رویداد را برای مشاهده آمار انتخاب کنید.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
