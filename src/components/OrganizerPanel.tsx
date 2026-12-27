import React, { useState, useEffect, useRef } from 'react';
import { Event } from '../types';
import { Calendar, Users, BarChart3, Edit, Copy, Trash2, Eye, Bookmark, CheckCircle, Ticket, Activity, QrCode, Power, X } from 'lucide-react';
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
        <div className="w-8 h-8 border-4 border-teal-600 dark:border-[#A78BFA] border-t-transparent rounded-full animate-spin"></div>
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
      <div className="flex items-center justify-between border-b border-gray-200 dark:border-white/10 pb-4">
        <div>
          <div className="flex gap-2">
            <div className="relative">
              <button onClick={() => setShowCreateMenu(!showCreateMenu)} className="bg-teal-600 dark:bg-[#7C3AED] text-white dark:text-white px-4 py-2 rounded-xl text-sm font-bold shadow-md hover:bg-teal-700 dark:hover:bg-[#6D28D9]">
                ایجاد جدید +
              </button>
              {showCreateMenu && (
                <div className="absolute top-12 right-0 w-72 max-w-[80vw] glass-strong rounded-xl shadow-xl border border-gray-200 dark:border-white/10 z-50 overflow-hidden">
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
          <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
            <Activity className="w-5 h-5 text-teal-600 dark:text-[#C4B5FD]" />
            داشبورد برگزارکننده
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">مدیریت رویدادها و مشاهده آمار</p>
        </div>
      </div>

      <KycCard />

      
      {createMode && (
        <div className="glass rounded-2xl p-6 shadow-sm border w-full relative">
          <button 
            onClick={() => setCreateMode(null)}
            aria-label="بستن فرم"
            className="absolute top-4 left-4 p-2 glass-soft text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-white/10 rounded-full"
          >
            <X className="w-5 h-5" />
          </button>
          <h3 className="font-bold text-lg mb-4 text-[#4C1D95] dark:text-gray-100">
            {createMode === 'PLACE' ? 'افزودن پاتوق جدید' : createMode === 'CHAIN' ? 'ساخت زنجیره جدید' : 'ایجاد رویداد جدید'}
          </h3>
          {createMode === 'EVENT' && <EventForm onSuccess={() => { setCreateMode(null); fetchEvents(); }} />}
          {createMode === 'PLACE' && <PlaceForm onSuccess={() => { setCreateMode(null); setContentVersion(v => v + 1); }} />}
          {createMode === 'CHAIN' && <ChainForm onSuccess={() => { setCreateMode(null); setContentVersion(v => v + 1); }} />}
        </div>
      )}

      {editingEvent ? (
        <div className="glass rounded-2xl p-6 shadow-sm border w-full relative">
          <button 
            onClick={() => setEditingEvent(null)}
            aria-label="بستن ویرایش"
            className="absolute top-4 left-4 p-2 glass-soft text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-white/10 rounded-full"
          >
            <X className="w-5 h-5" />
          </button>
          <h3 className="font-bold text-lg mb-4 text-[#4C1D95] dark:text-gray-100">ویرایش رویداد: {editingEvent.title}</h3>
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
        <div className="flex flex-col items-center justify-center py-16 glass-soft rounded-2xl border border-dashed border-gray-300 dark:border-white/20">
          <Calendar className="w-12 h-12 text-gray-300 mb-4" />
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
                  className={`relative overflow-hidden p-4 rounded-xl border cursor-pointer transition-all ${selectedEventId === event.id ? 'border-teal-600 dark:border-[#A78BFA] bg-teal-600/10 dark:bg-[#8B5CF6]/10 shadow-sm' : 'border-gray-300 dark:border-white/20 glass hover:border-teal-600/50 dark:hover:border-[#8B5CF6]/50 hover:shadow-sm'}`}
                >
                  <div className="relative z-10">
                  <div className="flex items-start justify-between gap-2 mb-1"><button type="button" onClick={(e) => { e.stopPropagation(); setSelectedEventId(event.id); }} className="font-bold text-gray-900 dark:text-gray-100 text-sm text-right">{event.title}</button><StatusBadge status={event.status} /></div>
                  <div className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400 mb-3">
                    <Calendar className="w-3.5 h-3.5 text-gray-600 dark:text-gray-400" />
                    {eventTimeLabel(event)}
                    {!owns(event) && <span className="mr-auto px-2 py-0.5 rounded-full bg-teal-600/10 text-teal-700 dark:bg-[#8B5CF6]/15 dark:text-[#C4B5FD] font-bold">همکار</span>}
                  </div>
                  <div className="flex items-center justify-between text-xs border-t border-gray-200 dark:border-white/10/60 pt-3">
                    <div className="flex items-center gap-2 text-gray-700 dark:text-gray-300">
                      <span className="flex items-center gap-1"><Ticket className="w-3.5 h-3.5"/> {event.cost > 0 ? `${pNum((event as any).ticketCount ?? 0)} بلیت` : `${pNum((event as any).rsvpCount ?? 0)} ثبت‌نام`}</span>
                    </div>
                    <div className="flex gap-1">
                      <button 
                        onClick={(e) => { e.stopPropagation(); setEditingEvent(event); }}
                        aria-label="ویرایش" className="p-2.5 rounded-lg glass-soft text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-white/10" title="ویرایش"
                      >
                        <Edit className="w-4 h-4" />
                      </button>
                      {owns(event) && <>{!['CANCELLED', 'HIDDEN'].includes(event.status || '') && <button type="button"
                        onClick={(e) => { e.stopPropagation(); toggleStatus(event.id, event.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED'); }}
                        aria-label={event.status === 'PUBLISHED' ? 'منتشر شده؛ برای پیش‌نویس کردن بزنید' : 'پیش‌نویس؛ برای انتشار بزنید'} className={`p-2.5 rounded-lg ${event.status === 'PUBLISHED' ? 'bg-green-500/20 text-green-600' : 'glass-soft text-gray-700 dark:text-gray-300'}`} title="تغییر وضعیت (انتشار/پیش‌نویس)"
                      >
                        <Power className="w-4 h-4" />
                      </button>}
                      <button 
                        onClick={(e) => { e.stopPropagation(); deleteEvent(event.id); }}
                        aria-label="حذف" className="p-2.5 rounded-lg bg-red-50 dark:bg-red-500/10 text-red-600 hover:bg-red-100" title="حذف"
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
              <div className="glass rounded-2xl border border-gray-300 dark:border-white/20 p-6 shadow-sm">
                <h3 className="font-bold text-gray-900 dark:text-gray-100 mb-6 flex items-center gap-2">
                  <BarChart3 className="w-5 h-5 text-teal-600 dark:text-[#C4B5FD]" />
                  آمار رویداد
                </h3>
                {events.some(e => e.id === selectedEventId && owns(e)) && (
                  <div className="mb-6">
                    <EventChangeActions key={selectedEventId} event={events.find(e => e.id === selectedEventId)!} onChanged={() => { fetchEvents(); fetchStats(selectedEventId); }} />
                  </div>
                )}
                
                {statsLoading ? (
                  <div className="flex justify-center py-10">
                    <div className="w-6 h-6 border-2 border-teal-600 dark:border-[#A78BFA] border-t-transparent rounded-full animate-spin"></div>
                  </div>
                ) : stats ? (
                  <div className="space-y-6">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                      <div className="bg-teal-600/10 dark:bg-[#8B5CF6]/10 rounded-xl p-4 flex flex-col items-center justify-center border border-teal-600/20 dark:border-[#8B5CF6]/20">
                        <Ticket className="w-6 h-6 text-teal-600 dark:text-[#C4B5FD] mb-2" />
                        <span className="text-2xl font-bold text-gray-900 dark:text-white">{pNum(stats.ticketsSold)}</span>
                        <span className="text-xs text-teal-600 dark:text-[#C4B5FD] mt-1">بلیت فروخته شده</span>
                      </div>
                      <div className="bg-green-50 dark:bg-green-500/10 rounded-xl p-4 flex flex-col items-center justify-center border border-green-100 dark:border-green-500/20">
                        <CheckCircle className="w-6 h-6 text-green-600 mb-2" />
                        <span className="text-2xl font-bold text-green-900 dark:text-green-100">{pNum(stats.rsvps)}</span>
                        <span className="text-xs text-green-700 dark:text-green-300 mt-1">ثبت‌نام (رایگان)</span>
                      </div>
                      <div className="bg-blue-50 dark:bg-blue-500/10 rounded-xl p-4 flex flex-col items-center justify-center border border-blue-100 dark:border-blue-500/20">
                        <Bookmark className="w-6 h-6 text-blue-600 mb-2" />
                        <span className="text-2xl font-bold text-blue-900 dark:text-blue-100">{pNum(stats.saves)}</span>
                        <span className="text-xs text-blue-700 dark:text-blue-300 mt-1">نشان شده</span>
                      </div>
                      <div className="bg-orange-50 dark:bg-orange-500/10 rounded-xl p-4 flex flex-col items-center justify-center border border-orange-100 dark:border-orange-500/20">
                        <Eye className="w-6 h-6 text-orange-600 mb-2" />
                        <span className="text-2xl font-bold text-orange-900 dark:text-orange-100">{pNum(stats.views)}</span>
                        <span className="text-xs text-orange-700 dark:text-orange-300 mt-1">بازدیدها</span>
                      </div>
                    </div>
                    <p className="text-xs text-gray-500">
                      ظرفیت: {pNum(stats.capacity)} • جای خالی: {pNum(stats.seatsLeft)} • ورود ثبت‌شده: {pNum(stats.checkedIn)} • لغو شده: {pNum(stats.cancelled)}
                    </p>
                    
                    <div className="bg-emerald-50 dark:bg-emerald-500/10 rounded-xl p-6 border border-emerald-100 dark:border-emerald-500/20 flex items-center justify-between">
                      <div>
                        <p className="text-sm text-emerald-700 dark:text-emerald-300 font-medium mb-1">مجموع درآمد</p>
                        <p className="text-2xl sm:text-3xl font-bold text-emerald-600 dark:text-emerald-300">{formatMoney(stats.revenue, (selected as any)?.currency)}</p>
                      </div>
                      <div className="w-12 h-12 glass rounded-full flex items-center justify-center shadow-sm text-emerald-600">
                        <Activity className="w-6 h-6" />
                      </div>
                    </div>

                    <div className="border-t border-gray-200 dark:border-white/10 pt-6">
                      <h4 className="font-bold text-gray-900 dark:text-gray-100 mb-4 flex items-center gap-2">
                        <Users className="w-4 h-4 text-gray-600 dark:text-gray-400" />
                        مدیریت شرکت‌کنندگان
                      </h4>
                      <div className="flex gap-3 flex-wrap">
                        <button
                          onClick={() => {
                            if (attendees) { setAttendees(null); return; }
                            loadAttendees(selectedEventId).then(setAttendees).catch(() => {});
                          }}
                          className="flex-1 glass border border-gray-300 dark:border-white/20 text-gray-700 dark:text-gray-200 py-2.5 rounded-xl text-sm font-medium hover:bg-gray-100"
                        >
                          {attendees ? 'بستن لیست' : 'لیست ثبت‌نامی‌ها'}
                        </button>
                        <button onClick={() => setShowScanner(true)} className="flex-1 bg-teal-600 dark:bg-[#7C3AED] text-white dark:text-white py-2.5 rounded-xl text-sm font-medium hover:bg-teal-700 dark:hover:bg-[#6D28D9] shadow-md flex items-center justify-center gap-2">
                          <QrCode className="w-4 h-4" /> ثبت ورود (QR / کد)
                        </button>
                        {selected && <button type="button" onClick={() => exportAttendees(selected)} className="glass border border-gray-300 dark:border-white/20 text-gray-700 dark:text-gray-200 py-2.5 px-4 rounded-xl text-sm font-medium">خروجی اکسل</button>}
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
              <div className="h-full flex flex-col items-center justify-center glass-soft rounded-2xl border border-dashed border-gray-300 dark:border-white/20 py-20">
                <BarChart3 className="w-12 h-12 text-gray-300 mb-4" />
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
