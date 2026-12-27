import React, { useState, useEffect, useRef } from 'react';
import { Event } from '../types';
import { Stats } from './Stats';
import { Calendar, Edit, Trash2, Plus, Ticket, QrCode, Power, X } from 'lucide-react';
import EventForm from './EventForm';
import PlaceForm from './PlaceForm';
import ChainForm from './ChainForm';
import { useToast } from './Toast';
import { CheckInModal } from './CheckInModal';
import { KycCard } from './KycCard';
import { CouponManager } from './CouponManager';
import { EventChangeActions } from './EventChangeActions';
import { useAppData } from '../lib/appData';
import { confirmDialog } from '../lib/dialog';
import { api } from '../lib/apiClient';
import { eventTimeLabel, formatMoney, pNum } from '../lib/format';
import { MyContent } from './MyContent';
import { StatusBadge } from './StatusBadge';

interface OrganizerPanelProps {
  userId: number;
}

export default function OrganizerPanel({ userId }: OrganizerPanelProps) {
  const { addToast } = useToast();
  const { profile } = useAppData();
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedEventId, setSelectedEventId] = useState<number | null>(null);
  const [stats, setStats] = useState<any>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [attendees, setAttendees] = useState<any[] | null>(null);
  const [editingEvent, setEditingEvent] = useState<Event | null>(null);
  const [createMode, setCreateMode] = useState<'EVENT' | 'PLACE' | 'CHAIN' | null>(null);
  const [showCreateMenu, setShowCreateMenu] = useState(false);
  const [contentVersion, setContentVersion] = useState(0);

  useEffect(() => {
    fetchEvents();
  }, [userId]);

  /** A co-organizer edits, sees the numbers and checks people in; the rest is for the organizer. */
  const owns = (event: Event) => event.organizerId === userId;

  const toggleStatus = async (id: number, status: string) => {
    if (status === 'DRAFT') {
      const ok = await confirmDialog({ title: 'برداشتن رویداد از سایت', message: 'رویداد پیش‌نویس می‌شود و تا انتشار دوباره برای کسی دیده نمی‌شود.', confirmText: 'پیش‌نویس کن', danger: true });
      if (!ok) return;
    }
    try {
      await api(`/api/events/${id}`, { method: 'PUT', body: { status } });
      fetchEvents();
      addToast(`وضعیت رویداد به ${status === 'PUBLISHED' ? 'منتشر شده' : 'پیش‌نویس'} تغییر یافت`, 'success');
    } catch { /* toast shown */ }
  };

  const deleteEvent = async (id: number) => {
    const ok = await confirmDialog({ title: 'حذف رویداد', message: 'این رویداد و همه ثبت‌نام‌های رایگان آن حذف می‌شود. رویدادهایی که بلیت فروخته‌اند را به‌جای حذف، پیش‌نویس کنید.', confirmText: 'حذف', danger: true });
    if (!ok) return;
    try {
      // The server refuses (with an explanation) when paid tickets exist.
      await api(`/api/events/${id}`, { method: 'DELETE' });
      setEvents(prev => prev.filter(e => e.id !== id));
      if (selectedEventId === id) setSelectedEventId(null);
      addToast('رویداد با موفقیت حذف شد', 'info');
    } catch { /* toast shown */ }
  };

  const fetchEvents = async () => {
    try {
      setEvents((await api<{ data: Event[] }>(`/api/organizer/events?userId=${userId}&team=1`)).data);
    } catch { /* toast shown */ } finally {
      setLoading(false);
    }
  };

  const selectedRef = useRef(selectedEventId);
  selectedRef.current = selectedEventId;
  useEffect(() => {
    setAttendees(null);
    if (selectedEventId) {
      fetchStats(selectedEventId);
    }
  }, [selectedEventId]);

  const fetchStats = async (id: number) => {
    setStatsLoading(true);
    setStats(null);
    // An answer about an event that is no longer selected is dropped.
    const current = () => selectedRef.current === id;
    try {
      const { data } = await api<{ data: any }>(`/api/organizer/events/${id}/stats`);
      if (current()) setStats(data);
    } catch { /* toast shown */
    } finally {
      if (current()) setStatsLoading(false);
    }
  };

  const selected = events.find(e => e.id === selectedEventId);
  const ATTENDANCE: Record<string, string> = { USED: 'وارد شد', ACTIVE: 'بلیت معتبر', RSVP: 'ثبت‌نام رایگان' };
  const loadAttendees = async (id: number) => (await api<{ data: any[] }>(`/api/organizer/events/${id}/attendees`)).data;
  /** The list as a spreadsheet file (UTF-8 with a mark, so Excel reads the Persian text). */
  const exportAttendees = async (event: Event) => {
    try {
      const rows = attendees || await loadAttendees(event.id);
      // A name that starts like a formula must stay text in Excel.
      const cell = (v: unknown) => { const s = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
      const csv = [['نام', 'بلیت', 'وضعیت'], ...rows.map(a => [a.name, a.label, ATTENDANCE[a.status] || a.status])].map(r => r.map(cell).join(',')).join('\r\n');
      const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
      Object.assign(document.createElement('a'), { href: url, download: `attendees-${event.id}.csv` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch { /* toast shown */ }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <div className="w-8 h-8 border-4 border-brand-600 dark:border-brand-400 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {showScanner && selectedEventId && (
        <CheckInModal
          eventId={selectedEventId}
          eventTitle={events.find(e => e.id === selectedEventId)?.title || ''}
          onClose={() => setShowScanner(false)}
          onCheckedIn={() => fetchStats(selectedEventId)}
        />
      )}
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-gray-900 dark:text-gray-100">پنل برگزارکننده</h1>
          <p className="text-sm text-gray-500 mt-0.5">مدیریت رویدادها و مشاهده آمار</p>
        </div>
        <div className="relative shrink-0">
              <button aria-expanded={showCreateMenu} onClick={() => setShowCreateMenu(!showCreateMenu)} className="bg-brand-600 dark:bg-brand-700 text-white px-4 min-h-[44px] rounded-xl text-sm font-semibold inline-flex items-center gap-1.5">
                <Plus className="w-4 h-4" /> ایجاد
              </button>
              {showCreateMenu && (
                <div className="absolute top-12 left-0 w-72 max-w-[80vw] sheet rounded-xl shadow-xl border z-50 overflow-hidden">
                  <button type="button" className="block w-full text-right p-3 hover:bg-gray-100 dark:hover:bg-white/5 transition-colors border-b border-gray-100 dark:border-white/5" onClick={() => { setCreateMode('PLACE'); setShowCreateMenu(false); }}>
                    <h4 className="font-bold text-sm text-gray-800 dark:text-gray-100">افزودن پاتوق</h4>
                    <p className="text-xs text-gray-500 mt-1">کسب‌وکار یا مکانی با ساعات کاری مشخص دارید؟ (مثل کافه، موزه)</p>
                  </button>
                  <button type="button" className="block w-full text-right p-3 hover:bg-gray-100 dark:hover:bg-white/5 transition-colors border-b border-gray-100 dark:border-white/5" onClick={() => { setCreateMode('EVENT'); setShowCreateMenu(false); }}>
                    <h4 className="font-bold text-sm text-gray-800 dark:text-gray-100">افزودن رویداد</h4>
                    <p className="text-xs text-gray-500 mt-1">برنامه خاصی با تاریخ و ساعت شروع و پایان دارید؟</p>
                  </button>
                  <button type="button" className="block w-full text-right p-3 hover:bg-gray-100 dark:hover:bg-white/5 transition-colors" onClick={() => { setCreateMode('CHAIN'); setShowCreateMenu(false); }}>
                    <h4 className="font-bold text-sm text-gray-800 dark:text-gray-100">ساخت زنجیره</h4>
                    <p className="text-xs text-gray-500 mt-1">چندین رویداد مرتبط دارید که می‌خواهید در یک قالب نمایش داده شوند؟</p>
                  </button>
                </div>
              )}
        </div>
      </div>

      <KycCard />

      
      {createMode && (
        <div className="card rounded-2xl p-4 sm:p-6 border w-full relative">
          <button 
            onClick={() => setCreateMode(null)}
            aria-label="بستن فرم"
            className="absolute top-4 left-4 p-2 soft text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-white/10 rounded-full"
          >
            <X className="w-5 h-5" />
          </button>
          <h3 className="font-bold text-lg mb-4 text-gray-900 dark:text-gray-100">
            {createMode === 'PLACE' ? 'پاتوق جدید' : createMode === 'CHAIN' ? 'زنجیره جدید' : 'رویداد جدید'}
          </h3>
          {createMode === 'EVENT' && <EventForm onSuccess={() => { setCreateMode(null); fetchEvents(); }} />}
          {createMode === 'PLACE' && <PlaceForm onSuccess={() => { setCreateMode(null); setContentVersion(v => v + 1); }} />}
          {createMode === 'CHAIN' && <ChainForm onSuccess={() => { setCreateMode(null); setContentVersion(v => v + 1); }} />}
        </div>
      )}

      {editingEvent ? (
        <div className="card rounded-2xl p-4 sm:p-6 border w-full relative">
          <button 
            onClick={() => setEditingEvent(null)}
            aria-label="بستن ویرایش"
            className="absolute top-4 left-4 p-2 soft text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-white/10 rounded-full"
          >
            <X className="w-5 h-5" />
          </button>
          <h3 className="font-bold text-lg mb-4 text-gray-900 dark:text-gray-100">ویرایش رویداد: {editingEvent.title}</h3>
          <EventForm 
            initialData={editingEvent} 
            coOrganizer={!owns(editingEvent)}
            onSuccess={() => {
              setEditingEvent(null);
              fetchEvents();
            }} 
          />
        </div>
      ) : events.length === 0 ? (
        <div className="card border rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center gap-4 justify-between">
          <div>
            <p className="font-semibold text-gray-900 dark:text-gray-100">هنوز رویدادی ندارید</p>
            <p className="text-sm text-gray-500 mt-0.5">اولین رویداد را ثبت کنید؛ آمار فروش و ثبت‌نام همین‌جا نمایش داده می‌شود.</p>
          </div>
          {!createMode && <button onClick={() => setCreateMode('EVENT')} className="shrink-0 px-4 min-h-[44px] rounded-xl bg-brand-600 dark:bg-brand-700 text-white text-sm font-semibold">ثبت رویداد</button>}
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
                  className={`relative overflow-hidden p-4 rounded-xl border cursor-pointer transition-all ${selectedEventId === event.id ? 'card !border-brand-600 dark:!border-brand-400 ring-1 ring-brand-600 dark:ring-brand-400' : 'card hover:border-gray-300 dark:hover:border-white/20'}`}
                >
                  <div className="relative z-10">
                  <div className="flex items-start justify-between gap-2 mb-1"><button type="button" onClick={(e) => { e.stopPropagation(); setSelectedEventId(event.id); }} className="font-bold text-gray-900 dark:text-gray-100 text-sm text-right">{event.title}</button><StatusBadge status={event.status} /></div>
                  <div className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400 mb-3">
                    <Calendar className="w-3.5 h-3.5 text-gray-600 dark:text-gray-400" />
                    {eventTimeLabel(event)}
                    {!owns(event) && <span className="mr-auto px-2 py-0.5 rounded-full bg-brand-600/10 text-brand-700 dark:bg-brand-600/15 dark:text-brand-300 font-bold">همکار</span>}
                  </div>
                  <div className="flex items-center justify-between text-xs border-t border-gray-100 dark:border-white/10 pt-3">
                    <div className="flex items-center gap-2 text-gray-700 dark:text-gray-300">
                      <span className="flex items-center gap-1"><Ticket className="w-3.5 h-3.5"/> {event.cost > 0 ? `${pNum((event as any).ticketCount ?? 0)} بلیت` : `${pNum((event as any).rsvpCount ?? 0)} ثبت‌نام`}</span>
                    </div>
                    <div className="flex gap-1">
                      <button 
                        onClick={(e) => { e.stopPropagation(); setEditingEvent(event); }}
                        aria-label="ویرایش" className="p-2.5 rounded-xl soft text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-white/10" title="ویرایش"
                      >
                        <Edit className="w-4 h-4" />
                      </button>
                      {owns(event) && <>{!['CANCELLED', 'HIDDEN'].includes(event.status || '') && <button type="button"
                        onClick={(e) => { e.stopPropagation(); toggleStatus(event.id, event.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED'); }}
                        aria-label={event.status === 'PUBLISHED' ? 'منتشر شده؛ برای پیش‌نویس کردن بزنید' : 'پیش‌نویس؛ برای انتشار بزنید'} className={`p-2.5 rounded-xl ${'soft '+(event.status === 'PUBLISHED' ? 'text-emerald-700 dark:text-emerald-400' : 'text-gray-600 dark:text-gray-300')}`} title="تغییر وضعیت (انتشار/پیش‌نویس)"
                      >
                        <Power className="w-4 h-4" />
                      </button>}
                      <button 
                        onClick={(e) => { e.stopPropagation(); deleteEvent(event.id); }}
                        aria-label="حذف" className="p-2.5 rounded-xl soft text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10" title="حذف"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button></>}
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
              <div className="card rounded-2xl border p-4 sm:p-6">
                <h3 className="font-bold text-gray-900 dark:text-gray-100 mb-4">آمار رویداد</h3>
                {events.some(e => e.id === selectedEventId && owns(e)) && (
                  <div className="mb-6">
                    <EventChangeActions key={selectedEventId} event={events.find(e => e.id === selectedEventId)!} onChanged={() => { fetchEvents(); fetchStats(selectedEventId); }} />
                  </div>
                )}
                
                {statsLoading ? (
                  <div className="flex justify-center py-10">
                    <div className="w-6 h-6 border-2 border-brand-600 dark:border-brand-400 border-t-transparent rounded-full animate-spin"></div>
                  </div>
                ) : stats ? (
                  <div className="space-y-6">
                    <Stats items={[
                      { label: 'بلیت فروخته‌شده', value: pNum(stats.ticketsSold) },
                      { label: 'ثبت‌نام رایگان', value: pNum(stats.rsvps) },
                      { label: 'ذخیره‌شده', value: pNum(stats.saves) },
                      { label: 'بازدید', value: pNum(stats.views) },
                    ]} />
                    <dl className="text-sm divide-y divide-[var(--line)]">
                      {[
                        ['مجموع درآمد', formatMoney(stats.revenue, (selected as any)?.currency)],
                        ['ظرفیت', pNum(stats.capacity)],
                        ['جای خالی', pNum(stats.seatsLeft)],
                        ['ورود ثبت‌شده', pNum(stats.checkedIn)],
                        ['لغوشده', pNum(stats.cancelled)],
                      ].map(([label, value], i) => (
                        <div key={label} className="flex items-center justify-between py-2.5">
                          <dt className="text-gray-600 dark:text-gray-400">{label}</dt>
                          <dd className={i === 0 ? 'text-base font-bold text-gray-900 dark:text-gray-100' : 'text-gray-900 dark:text-gray-100'}>{value}</dd>
                        </div>
                      ))}
                    </dl>

                    <div className="border-t border-gray-200 dark:border-white/10 pt-6">
                      <h4 className="font-bold text-gray-900 dark:text-gray-100 mb-3">مدیریت شرکت‌کنندگان
                      </h4>
                      <div className="flex gap-3 flex-wrap">
                        <button
                          onClick={() => {
                            if (attendees) { setAttendees(null); return; }
                            loadAttendees(selectedEventId).then(setAttendees).catch(() => {});
                          }}
                          className="flex-1 card border border-gray-300 dark:border-white/20 text-gray-700 dark:text-gray-200 py-2.5 rounded-xl text-sm font-medium hover:bg-gray-100"
                        >
                          {attendees ? 'بستن لیست' : 'لیست ثبت‌نامی‌ها'}
                        </button>
                        <button onClick={() => setShowScanner(true)} className="flex-1 bg-brand-600 dark:bg-brand-700 text-white py-2.5 rounded-xl text-sm font-medium hover:bg-brand-700 dark:hover:bg-brand-800 flex items-center justify-center gap-2">
                          <QrCode className="w-4 h-4" /> ثبت ورود (QR / کد)
                        </button>
                        {selected && <button type="button" onClick={() => exportAttendees(selected)} className="card border border-gray-300 dark:border-white/20 text-gray-700 dark:text-gray-200 py-2.5 px-4 rounded-xl text-sm font-medium">خروجی اکسل</button>}
                      </div>
                      {attendees && (
                        <ul className="mt-4 divide-y divide-gray-100 dark:divide-white/10 text-sm max-h-72 overflow-y-auto">
                          {attendees.length === 0 && <li className="py-3 text-gray-500">هنوز کسی ثبت‌نام نکرده است.</li>}
                          {attendees.map((a: any, i: number) => (
                            <li key={i} className="py-2 flex justify-between gap-2">
                              <span className="text-gray-800 dark:text-gray-200">{a.name}{a.label ? ` (${a.label})` : ''}</span>
                              <span className="text-xs text-gray-500">{ATTENDANCE[a.status] || a.status}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="text-gray-500 dark:text-gray-400 text-center py-4">خطا در دریافت آمار.</p>
                )}
              </div>
            ) : (
              <div className="card border rounded-2xl p-6 text-center">
                
                <p className="text-gray-500 dark:text-gray-400 font-medium">یک رویداد را برای مشاهده آمار انتخاب کنید.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {!createMode && !editingEvent && <MyContent version={contentVersion} />}
      {!createMode && !editingEvent && <CouponManager events={events.filter(owns)} isAdmin={profile?.role === 'ADMIN'} />}
    </div>
  );
}
