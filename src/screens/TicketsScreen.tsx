import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { CreditCard, Calendar, CheckCircle, XCircle, WifiOff, Clock, Gift } from 'lucide-react';
import { useAppData } from '../lib/appData';
import { useAuth } from '../lib/AuthContext';
import { api, showToast } from '../lib/apiClient';
import { confirmDialog, promptDialog } from '../lib/dialog';
import { navigate, useLocation } from '../lib/router';
import { EventCard } from '../components/EventCard';
import { eventTimeLabel, formatMoney, pNum } from '../lib/format';

interface TicketRow {
  tickets: { id: number; code: string; status: 'ACTIVE' | 'USED' | 'CANCELLED' | 'PENDING_PAYMENT'; amount: number; holderLabel?: string; usedAt?: string };
  events: any;
  order?: { id: number; status: string } | null;
  canCancel: boolean;
  canTransfer?: boolean;
  refund?: { status: 'REQUESTED' | 'PAID'; paidAt: string | null } | null;
}

const STATUS_LABEL: Record<string, string> = { ACTIVE: 'معتبر', USED: 'استفاده شده', CANCELLED: 'لغو شده', PENDING_PAYMENT: 'در انتظار پرداخت' };

/** What the return from the payment gateway means. */
const PAYMENT_RESULT: Record<string, { tone: 'ok' | 'wait' | 'bad'; text: string }> = {
  success: { tone: 'ok', text: 'پرداخت موفق بود؛ بلیتت پایین همین صفحه‌ست.' },
  failed: { tone: 'bad', text: 'پرداخت انجام نشد. اگه پولی از حسابت کم شده، بانک حداکثر تا ۷۲ ساعت برش می‌گردونه. می‌تونی دوباره امتحان کنی.' },
  pending: { tone: 'wait', text: 'هنوز از درگاه پاسخ قطعی نگرفته‌ایم. جات رو نگه داشتیم و نتیجه تا چند دقیقه دیگه همین‌جا و توی اعلان‌ها میاد؛ دوباره پرداخت نکن.' },
  late: { tone: 'bad', text: 'مهلت این خرید تموم شده بود و بلیتی صادر نشد. اگه پولی از حسابت کم شده، برمی‌گرده. می‌تونی دوباره بخری.' },
  refund: { tone: 'wait', text: 'پرداختت دیر رسید و دیگه جا نبود یا رویداد بسته شده بود. کل پول توی صف بازپرداخته.' },
  unknown: { tone: 'bad', text: 'این پرداخت پیدا نشد. اگه پولی از حسابت کم شده، از پشتیبانی پیگیری کن.' },
};
const TONE = {
  ok: 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-200',
  wait: 'bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-200',
  bad: 'bg-red-50 border-red-200 text-red-900 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-200',
};

function TicketQr({ code }: { code: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    // The QR encodes the code only; the organizer's check-in screen accepts it as typed or scanned.
    QRCode.toDataURL(`MEVENT:${code}`, { margin: 1, width: 160, errorCorrectionLevel: 'M' }).then(setSrc).catch(() => setSrc(''));
  }, [code]);
  return src ? <img src={src} alt={`کد QR بلیت ${code}`} className="w-32 h-32 rounded-xl bg-white p-1" /> : <div className="w-32 h-32 rounded-xl soft animate-pulse" />;
}

export function TicketsScreen() {
  const { dbUserId } = useAuth();
  const { rsvpEvents, savedEvents, refreshLists, refreshProfile } = useAppData();
  const { query } = useLocation();
  const [tickets, setTickets] = useState<TicketRow[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [transfers, setTransfers] = useState<{ incoming: any[]; outgoing: any[] }>({ incoming: [], outgoing: [] });
  const payment = query.get('payment');
  const result = payment ? PAYMENT_RESULT[payment] || PAYMENT_RESULT.unknown : null;

  const load = () => {
    if (!dbUserId) return;
    api<{ data: TicketRow[] }>(`/api/users/${dbUserId}/tickets`, { silent: true })
      .then(d => { setTickets(d.data); setOffline(!navigator.onLine); })
      .catch(() => { setTickets(t => t || []); setOffline(true); });
    api<{ data: { incoming: any[]; outgoing: any[] } }>('/api/transfers', { silent: true }).then(d => setTransfers(d.data)).catch(() => {});
  };

  const transfer = async (row: TicketRow) => {
    const phone = await promptDialog({
      title: 'انتقال بلیت',
      message: `بلیت «${row.events.title}» رو برای چه شماره‌ای بفرستیم؟ گیرنده با همین شماره وارد می‌ونت می‌شه و بلیت رو قبول می‌کنه؛ کد ورود عوض می‌شه. بلیت منتقل‌شده لغو و بازپرداخت نداره.`,
      placeholder: '09123456789',
      confirmText: 'ارسال بلیت',
    });
    if (!phone) return;
    try {
      const res = await api<any>(`/api/tickets/${row.tickets.id}/transfer`, { body: { phone } });
      showToast(res.message, 'success');
      load();
    } catch { /* toast shown */ }
  };

  const respond = async (id: number, action: 'accept' | 'decline' | 'cancel') => {
    try {
      const res = await api<any>(`/api/transfers/${id}/${action}`, { body: {} });
      showToast(action === 'accept' ? res.message : action === 'decline' ? 'انتقال رد شد.' : 'انتقال لغو شد.', action === 'accept' ? 'success' : 'info');
      load();
      if (action === 'accept') refreshLists();
    } catch { /* toast shown */ }
  };

  useEffect(() => { load(); refreshLists(); }, [dbUserId]);

  useEffect(() => {
    if (payment === 'success') refreshProfile();
  }, [payment]);

  const cancel = async (row: TicketRow) => {
    const paid = row.tickets.amount > 0;
    const ok = await confirmDialog({
      title: 'لغو بلیت',
      message: paid
        ? `بلیت «${row.events.title}» لغو می‌شه و مبلغ ${formatMoney(row.tickets.amount, row.events.currency)} بازپرداخت می‌شه. این کار برگشت نداره.`
        : `بلیت «${row.events.title}» رو لغو کنم؟`,
      confirmText: 'لغو بلیت',
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await api<any>(`/api/tickets/${row.tickets.id}/cancel`, { body: {} });
      showToast(res.message || 'بلیت لغو شد.', 'success');
      load();
      refreshLists();
      refreshProfile();
    } catch { /* toast shown */ }
  };

  const active = (tickets || []).filter(t => t.tickets.status === 'ACTIVE' || t.tickets.status === 'PENDING_PAYMENT');
  const past = (tickets || []).filter(t => t.tickets.status === 'USED' || t.tickets.status === 'CANCELLED');

  return (
    <div className="space-y-10">
      {result && (
        <div role="status" className={`rounded-2xl p-4 border flex items-center gap-3 ${TONE[result.tone]}`}>
          {result.tone === 'ok' ? <CheckCircle className="w-6 h-6 shrink-0" /> : result.tone === 'wait' ? <Clock className="w-6 h-6 shrink-0" /> : <XCircle className="w-6 h-6 shrink-0" />}
          <span className="font-bold text-sm flex-1">{result.text}</span>
          <button onClick={() => navigate('/tickets', { replace: true })} className="text-xs underline">بستن</button>
        </div>
      )}

      {transfers.incoming.length > 0 && (
        <section className="space-y-2" aria-label="بلیت‌های فرستاده‌شده برای تو">
          {transfers.incoming.map(t => (
            <div key={t.id} className="rounded-2xl border border-brand-600/30 bg-brand-600/5 p-4 flex items-center justify-between gap-3 flex-wrap">
              <p className="text-sm"><Gift className="w-4 h-4 inline ml-1 text-brand-600" /> <b>{t.fromName}</b> بلیت «{t.eventTitle}» رو برات فرستاده.</p>
              <div className="flex gap-2">
                <button onClick={() => respond(t.id, 'accept')} className="px-4 py-2 rounded-xl bg-brand-600 dark:bg-brand-700 text-white text-sm font-semibold">پذیرفتن</button>
                <button onClick={() => respond(t.id, 'decline')} className="px-4 py-2 rounded-xl soft text-sm">رد</button>
              </div>
            </div>
          ))}
        </section>
      )}

      <section>
        <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-1">بلیت‌های من</h2>
        <p className="text-sm text-gray-500 mb-4">موقع ورود کد QR رو به برگزارکننده نشون بده.{offline ? ' (نمایش آفلاین از آخرین دریافت)' : ''}</p>
        {offline && <p className="text-xs flex items-center gap-1 text-amber-600 mb-3"><WifiOff className="w-4 h-4" /> اینترنت وصل نیست؛ آخرین اطلاعات ذخیره‌شده رو می‌بینی.</p>}
        {tickets === null ? (
          <div className="h-32 rounded-2xl soft animate-pulse" />
        ) : active.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10">
            <CreditCard className="w-14 h-14 text-gray-300 dark:text-gray-600 mb-3" />
            <p className="text-gray-600 dark:text-gray-400 font-medium">فعلاً بلیتی نداری.</p>
            <button onClick={() => navigate('/')} className="mt-3 px-4 py-2.5 rounded-xl text-sm font-bold text-brand-600 dark:text-brand-300 bg-brand-600/10 dark:bg-brand-600/10">یه برنامه پیدا کن</button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {active.map(row => (
              <div key={row.tickets.id} className="card rounded-2xl border p-4 flex gap-4">
                {row.tickets.status === 'ACTIVE' ? <TicketQr code={row.tickets.code} /> : (
                  <div className="w-32 h-32 rounded-xl soft flex flex-col items-center justify-center text-xs text-gray-600 gap-2"><Clock className="w-6 h-6" /> {row.order?.status === 'VERIFYING' ? 'در حال بررسی پرداخت' : 'در انتظار پرداخت'}</div>
                )}
                <div className="flex-1 min-w-0">
                  <button onClick={() => navigate(`/events/${row.events.id}`)} className="font-bold text-gray-900 dark:text-gray-100 mb-1 text-right hover:underline">{row.events.title}</button>
                  <p className="text-xs text-gray-600 dark:text-gray-400 flex items-center gap-1 mb-2"><Calendar className="w-3.5 h-3.5" /> {eventTimeLabel(row.events)}</p>
                  {(row.events as any).postponedFrom && (
                    <p className="text-xs text-amber-700 dark:text-amber-300 mb-2">زمان رویداد عوض شده؛ تا قبل از زمان جدید می‌تونی بلیت رو با بازپرداخت کامل لغو کنی.</p>
                  )}
                  <p className="text-xs font-mono tracking-widest soft rounded-xl px-2 py-1 inline-block mb-2" dir="ltr">{row.tickets.code}</p>
                  <p className="text-xs text-gray-600 dark:text-gray-400">{row.tickets.holderLabel || 'بلیت'} • {row.order?.status === 'VERIFYING' && row.tickets.status === 'PENDING_PAYMENT' ? 'در حال بررسی پرداخت' : STATUS_LABEL[row.tickets.status]} • {row.tickets.amount ? formatMoney(row.tickets.amount, row.events.currency) : 'رایگان'}</p>
                  {(() => {
                    const pending = transfers.outgoing.find(t => t.ticketId === row.tickets.id);
                    if (pending) return (
                      <p className="mt-3 text-xs text-brand-700 dark:text-brand-300">در انتظار پذیرش <span dir="ltr">{pending.toPhone}</span> · <button onClick={() => respond(pending.id, 'cancel')} className="underline">لغو انتقال</button></p>
                    );
                    return (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {row.canTransfer && <button onClick={() => transfer(row)} className="whitespace-nowrap min-h-[44px] text-sm font-semibold text-gray-800 dark:text-gray-200 px-4 rounded-xl soft">انتقال به دیگری</button>}
                        {row.canCancel && <button onClick={() => cancel(row)} className="whitespace-nowrap min-h-[44px] text-sm font-semibold text-red-700 dark:text-red-300 px-4 rounded-xl hover:bg-red-50 dark:hover:bg-red-500/10">لغو بلیت</button>}
                      </div>
                    );
                  })()}
                </div>
              </div>
            ))}
          </div>
        )}
        {past.length > 0 && (
          <details className="mt-4">
            <summary className="text-sm font-semibold text-gray-600 dark:text-gray-400 cursor-pointer">بلیت‌های گذشته و لغوشده ({pNum(past.length)})</summary>
            <ul className="mt-3 space-y-2">
              {past.map(row => (
                <li key={row.tickets.id} className="text-sm flex justify-between soft rounded-xl px-3 py-2">
                  <span className="truncate">{row.events.title}</span>
                  <span className="text-xs text-gray-500 shrink-0">
                    {(row.events as any).status === 'CANCELLED' ? 'رویداد لغو شد' : STATUS_LABEL[row.tickets.status]}
                    {row.refund?.status === 'REQUESTED' ? ' • در انتظار بازپرداخت' : row.refund?.status === 'PAID' ? ' • بازپرداخت شد' : ''}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section>
        <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-4">برنامه‌هایی که می‌رم</h2>
        {rsvpEvents.length === 0 ? (
          <p className="text-gray-600 dark:text-gray-400 py-6 text-center">هنوز برای برنامه‌ای ثبت‌نام نکردی.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-5">{rsvpEvents.map(e => <EventCard key={e.id} event={e} />)}</div>
        )}
      </section>

      <section>
        <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-4">ذخیره‌شده‌ها</h2>
        {savedEvents.length === 0 ? (
          <p className="text-gray-600 dark:text-gray-400 py-6 text-center">هنوز برنامه‌ای ذخیره نکردی.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-5">{savedEvents.map(e => <EventCard key={e.id} event={e} />)}</div>
        )}
      </section>
    </div>
  );
}
