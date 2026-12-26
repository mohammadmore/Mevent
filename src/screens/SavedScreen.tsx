import { Bookmark, Calendar, CheckCircle, CreditCard, type LucideIcon } from 'lucide-react';
import type { Event } from '../types';
import { EventCard, EventTags } from '../components/EventCard';
import { eventTimeLabel } from '../lib/format';
import type { TicketRow, TicketStatus } from '../lib/useMyEvents';

interface SavedScreenProps {
  tickets: TicketRow[];
  going: Event[];
  saved: Event[];
  onOpen: (event: Event) => void;
  onCancelTicket: (ticketId: number) => void;
  onDiscover: () => void;
}

const STATUS_LABELS: Record<TicketStatus, string> = {
  PENDING: 'در انتظار پرداخت',
  PAID: 'معتبر',
  CANCELLED: 'لغو شده',
  REFUND_PENDING: 'در نوبت بازپرداخت',
  REFUNDED: 'مبلغ برگشت داده شد',
};

const COLUMNS = 'columns-1 sm:columns-2 lg:columns-3 gap-4 space-y-4';

function Empty({ icon: Icon, text, onDiscover }: { icon: LucideIcon; text: string; onDiscover: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center py-10">
      <Icon className="w-10 h-10 text-gray-500 dark:text-gray-400 mb-4" />
      <p className="text-center text-gray-600 dark:text-gray-400 font-medium">{text}</p>
      <button onClick={onDiscover} className="mt-4 text-sm font-bold text-teal-600 dark:text-accent">کشف رویدادها</button>
    </div>
  );
}

export function SavedScreen({ tickets, going, saved, onOpen, onCancelTicket, onDiscover }: SavedScreenProps) {
  const cancel = (id: number) => {
    if (confirm('این بلیت پس داده شود؟ جای شما آزاد می‌شود.')) onCancelTicket(id);
  };
  const heading = 'text-xl font-bold text-olive dark:text-gray-100 mb-4';
  const lists = [
    { title: 'رویدادهایی که می‌روم', events: going, state: 'going', badge: 'منم میرم', icon: CheckCircle, empty: 'هنوز برای رویدادی ثبت‌نام نکرده‌اید.' },
    { title: 'رویدادهای نشان‌شده', events: saved, state: 'saved', badge: 'نشان شده', icon: Bookmark, empty: 'هنوز رویدادی نشان نکرده‌اید.' },
  ] as const;

  return (
    <div className="space-y-8">
      <section>
        <h2 className={heading}>بلیت‌های من</h2>
        {tickets.length === 0 && <Empty icon={CreditCard} text="شما هنوز بلیتی نخریده‌اید." onDiscover={onDiscover} />}
        <div className={COLUMNS}>
          {tickets.map(({ tickets: ticket, events: event }) => (
            <div key={ticket.id} className="break-inside-avoid bg-teal-600/10 dark:bg-accent/10 rounded-2xl border border-teal-600/20 dark:border-accent/20 p-4 shadow-sm flex items-start gap-4">
              <div className="bg-white/90 dark:bg-surface p-3 rounded-xl shadow-sm shrink-0">
                <CreditCard className="w-6 h-6 text-teal-600 dark:text-accent" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="font-bold text-olive dark:text-gray-100 mb-1"><button onClick={() => onOpen(event)} className="text-right hover:underline">{event.title}</button></h3>
                <p className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-2 break-all">
                  کد پیگیری: <span dir="ltr" className="select-all">{ticket.paymentId}</span>
                </p>
                <div className="flex items-center gap-1.5 text-xs font-medium text-gray-600 dark:text-gray-400">
                  <Calendar className="w-4 h-4 shrink-0" />
                  <span className="truncate">{eventTimeLabel(event)}</span>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2 text-xs">
                  <span className={`px-2 py-1 rounded-lg font-bold ${ticket.paymentStatus === 'PAID' ? 'bg-teal-600/20 dark:bg-accent/20 text-teal-800 dark:text-accent' : 'bg-gray-200 dark:bg-white/10 text-gray-700 dark:text-gray-300'}`}>
                    {ticket.checkedInAt ? 'استفاده شده' : STATUS_LABELS[ticket.paymentStatus]}
                  </span>
                  {ticket.paymentStatus === 'PAID' && !ticket.checkedInAt && !(event.startTime && new Date(event.startTime) < new Date()) && (
                    <button onClick={() => cancel(ticket.id)} className="font-bold text-red-600 dark:text-red-400 hover:underline">پس دادن بلیت</button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {lists.map(({ title, events, state, badge, icon, empty }) => (
        <section key={state}>
          <h2 className={heading}>{title}</h2>
          {events.length === 0 && <Empty icon={icon} text={empty} onDiscover={onDiscover} />}
          <div className={COLUMNS}>
            {events.map((event) => (
              <EventCard key={event.id} event={event} state={state} onOpen={() => onOpen(event)}>
                <div className="flex flex-wrap gap-1.5">
                  <span className="bg-white/60 dark:bg-white/10 text-gray-800 dark:text-gray-100 px-2.5 py-1 rounded-lg text-xs font-bold">{badge}</span>
                  <EventTags tags={event.tags?.slice(0, 2)} />
                </div>
              </EventCard>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
