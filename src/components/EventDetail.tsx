import React, { useState, lazy, Suspense } from 'react';
import { Event } from '../types';
import { useAuth } from '../lib/AuthContext';
import { ArrowRight, MapPin, Map, Calendar, Clock, Share2, Ticket, ExternalLink, CheckCircle, X, Info, Flag, Users, Wallet, Bookmark } from 'lucide-react';
import { api, showToast } from '../lib/apiClient';
import { promptDialog } from '../lib/dialog';
import { absoluteUrl } from '../lib/router';
import { useAppData } from '../lib/appData';
import { VibeChips } from './VibeChips';
import { GoTogether } from './GoTogether';
import { formatDateParts, formatEnd, formatEventDate, fuzzyTimeLabel, pNum, softPrice, placeTypeLabel, hoursLabel } from '../lib/format';
import { isEventOver } from '../lib/time';
import { cleanUrl, socialUrl } from '../lib/links';
import { isCinemaEvent, isRetiredField } from '../lib/eventFields';
import { useEscape } from '../lib/useEscape';

export const REPORT_REASONS = ['اطلاعات نادرست یا گمراه‌کننده', 'کلاهبرداری یا فروش بلیت جعلی', 'محتوای نامناسب یا توهین‌آمیز', 'رویداد لغو شده است', 'تکراری یا اسپم'];
import { Cover } from './Cover';
import { PriceWidget } from './PriceWidget';
import { Avatar } from './Avatar';
import { NavigationLinks } from './NavigationLinks';
import { WaitlistControl, WaitlistBanner, useWaitlist } from './WaitlistControl';
const MiniMap = lazy(() => import('./MiniMap'));

interface EventDetailProps {
  isSaved: boolean;
  onToggleSave: () => void;
  event: Event;
  onBack: () => void;
  onBuyTicket: (e: React.MouseEvent, event: Event) => void;
  onRsvp: (e: React.MouseEvent, event: Event) => void;
  isRsvp?: boolean;
  onOrganizerClick?: (organizerId: number) => void;
}


// Dates are shown in Iran time for every visitor.
const formatDetailDate = (dateString: string | Date) => formatDateParts(dateString);
const advancedLabels: Record<string, string> = {

  director: 'کارگردان',
  producer: 'تهیه‌کننده',
  writer: 'نویسنده / فیلمنامه‌نویس',
  mainCast: 'بازیگران اصلی',
  supportingCast: 'بازیگران فرعی',
  cinematographer: 'مدیر فیلمبرداری',
  editor: 'تدوین‌گر',
  composer: 'آهنگساز',
  soundDesigner: 'طراح صدا / صداگذار',
  productionDesign: 'طراح صحنه و لباس',
  makeupArtist: 'طراح چهره‌پردازی',
  vfx: 'جلوه‌های ویژه (VFX)',
  genre: 'ژانر فیلم',
  ageRating: 'رده سنی',
  productionYear: 'سال ساخت',
  duration: 'مدت زمان فیلم',
  originalLanguage: 'زبان اصلی',
  subtitles: 'وضعیت زیرنویس/دوبله',
  nationalAwards: 'جوایز داخلی',
  internationalAwards: 'جوایز بین‌المللی',
  festivals: 'حضور در جشنواره‌ها',

  dressCode: 'کد پوشش (Dress Code)',
  parking: 'وضعیت پارکینگ',
  accessibility: 'امکانات برای توان‌یابان',
  ageRestriction: 'محدودیت سنی',
  foodAndDrink: 'پذیرایی و غذا',
  weatherPolicy: 'شرایط آب و هوایی',
  itemsToBring: 'لوازم مورد نیاز',
  prohibitedItems: 'لوازم ممنوعه',
  scheduleDetails: 'جزئیات زمان‌بندی',
  speakersOrPerformers: 'سخنرانان / اجراکنندگان',
  networkingOpportunities: 'فرصت‌های شبکه‌سازی',
  photographyPolicy: 'قوانین عکاسی',
  merchandise: 'فروش محصولات/مرچندایز',
  wifiAvailability: 'وضعیت اینترنت (Wi-Fi)',
  restrooms: 'سرویس‌های بهداشتی',
  securityInfo: 'اطلاعات امنیتی',
  firstAid: 'کمک‌های اولیه',
  publicTransport: 'دسترسی با نقلیه عمومی',
  accommodationOptions: 'امکانات اقامتی',
};

export function EventDetail({ event, onBack, onBuyTicket, isSaved, onToggleSave, onRsvp, isRsvp, onOrganizerClick }: EventDetailProps) {

  const [advancedFieldsConfig, setAdvancedFieldsConfig] = React.useState<any[]>([]);
  const [basicFieldsConfig, setBasicFieldsConfig] = React.useState<any[]>([]);
  
  React.useEffect(() => {
    api('/api/admin/settings', { silent: true })
      .then(data => {
        if (data.data?.event_basic_fields) {
          setBasicFieldsConfig(data.data.event_basic_fields);
        }
        if (data.data?.event_advanced_fields) {
          setAdvancedFieldsConfig(data.data.event_advanced_fields);
        }
      })
      .catch(console.error);
  }, []);
  const [isMapModalOpen, setIsMapModalOpen] = useState(false);
  const coord = (v: unknown) => (v === null || v === undefined || v === '' || isNaN(Number(v)) ? null : Number(v));
  const mapLat = coord(event.location?.lat ?? (event as any).lat);
  const mapLng = coord(event.location?.lng ?? (event as any).lng);
  const [isImageModalOpen, setIsImageModalOpen] = useState(false);
  const [activeModalImage, setActiveModalImage] = useState<string | null>(null);
  const [similarEvents, setSimilarEvents] = useState<Event[]>([]);
  const [nearbyPlaces, setNearbyPlaces] = useState<any[]>([]);

  const containerRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [event.id]);

  React.useEffect(() => {
    api(`/api/events/${event.id}/similar`, { silent: true })
      .then(data => {
        if (data && data.data) {
          setSimilarEvents(data.data);
        }
      })
      .catch(console.error);

    api(`/api/events/${event.id}/nearby-places`, { silent: true })
      .then(data => {
        if (data?.data) setNearbyPlaces(data.data);
      })
      .catch(console.error);
  }, [event.id]);
  const { dbUserId } = useAuth();
  const { requireLogin } = useAppData();
  
  const getFieldLabel = (name: string, defaultLabel: string) => {
    return basicFieldsConfig.find(f => f.name === name)?.label || defaultLabel;
  };
  
  const handleShare = async () => {
    if (dbUserId) {
      try {
        // Sharing is rewarded once per event; the server decides whether points are due.
        const data = await api<any>('/api/interactions', { body: { eventId: event.id, type: 'SHARE' }, silent: true });
        if (data?.pointsAwarded > 0) {
          showToast(`${pNum(data.pointsAwarded)} امتیاز بابت اشتراک‌گذاری رویداد دریافت کردید!`, 'success');
        }
      } catch (err) {}
    }

    // Always share the event's own address, not whatever page the user is on.
    const url = absoluteUrl(`/events/${event.id}`);
    if (navigator.share) {
      navigator.share({ title: event.title, text: event.description, url }).catch(() => {});
    } else {
      navigator.clipboard.writeText(url).then(() => showToast('لینک رویداد کپی شد', 'success')).catch(() => {});
    }
  };

  const handleReport = async () => {
    if (!requireLogin()) return;
    const reason = await promptDialog({
      title: 'گزارش تخلف',
      message: 'این رویداد چه مشکلی داره؟ مدیرها گزارشت رو بررسی می‌کنن.',
      choices: REPORT_REASONS,
      placeholder: 'یا دلیل را بنویسید...',
      confirmText: 'ارسال گزارش',
    });
    if (!reason) return;
    api<any>('/api/reports', { body: { targetType: 'EVENT', targetId: event.id, reason } })
      .then(res => showToast(res.message, 'success'))
      .catch(() => {});
  };

  const seatsLeft = typeof event.seatsLeft === 'number' ? event.seatsLeft : null;
  const isCancelled = (event as any).status === 'CANCELLED';
  const [waitlist, setWaitlist] = useWaitlist(event);
  const over = isEventOver(event);
  const soldOut = seatsLeft === 0 && !isRsvp;
  useEscape(isMapModalOpen, () => setIsMapModalOpen(false));
  useEscape(isImageModalOpen, () => setIsImageModalOpen(false));
  const website = cleanUrl(event.website);
  const socials = [
    { label: 'اینستاگرام', url: socialUrl('instagram', event.instagram) },
    { label: 'تلگرام', url: socialUrl('telegram', event.telegram) },
    { label: 'توییتر', url: socialUrl('twitter', event.twitter) },
  ].filter(s => s.url);

  const isCinema = isCinemaEvent(event.tags);

  const showPrice = !isCancelled && !over && !event.ticketUrl && !soldOut;
  const place = event.location?.address || (event as any).address || 'مکان نامشخص';
  const iconButton = 'w-10 h-10 rounded-full flex items-center justify-center text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-white/10';

  const action = (
    <>
        {seatsLeft !== null && !event.ticketUrl && !over && !isCancelled && (
          <p className={`text-sm mb-2 flex items-center gap-1.5 ${seatsLeft <= 10 ? 'text-amber-700 dark:text-amber-400 font-medium' : 'text-gray-500'}`}>
            <Users className="w-3.5 h-3.5" /> {seatsLeft === 0 ? 'ظرفیتش پر شده' : `${pNum(seatsLeft)} جای خالی از ${pNum(event.capacity)}`}
          </p>
        )}
        <WaitlistBanner waitlist={waitlist} />
        {soldOut && !isCancelled && !over && !event.ticketUrl ? (
          <WaitlistControl event={event} waitlist={waitlist} onChange={setWaitlist} />
        ) : (
        <button 
          disabled={isCancelled || over || (soldOut && !event.ticketUrl)}
          onClick={(e) => event.cost > 0 || event.ticketUrl ? onBuyTicket(e, event) : onRsvp(e, event)}
          className={`w-full min-h-[48px] px-4 rounded-xl font-semibold flex items-center justify-center gap-2 disabled:opacity-60 ${isRsvp ? 'soft text-gray-900 dark:text-gray-100' : 'bg-brand-600 dark:bg-brand-700 text-white'}`}
        >
          {event.ticketUrl ? <ExternalLink className="w-5 h-5" /> : (isRsvp ? <CheckCircle className="w-5 h-5" /> : <Ticket className="w-5 h-5" />)}
          {isCancelled ? 'لغو شده' : over ? 'برگزار شد' : event.ticketUrl ? 'تهیه بلیت از سایت رسمی' : soldOut ? 'ظرفیت تکمیل' : (event.cost > 0 ? (isRsvp ? 'یه بلیت دیگه می‌خوام' : 'می‌خوام برم') : (isRsvp ? 'لغو ثبت‌نام' : 'منم میام'))}
        </button>
        )}
    </>
  );

  // When, where and how much. Films have a list of cinemas and showtimes instead.
  const facts = !isCinema && (
    <dl className="space-y-4">
      <div className="flex items-start gap-3">
        <Calendar className="w-5 h-5 mt-0.5 shrink-0 text-brand-600 dark:text-brand-300" />
        <div>
          <dt className="sr-only">تاریخ و زمان</dt>
          {event.startTime ? (
            <dd>
              <span className="block font-semibold text-gray-900 dark:text-gray-100">{formatDetailDate(event.startTime).datePart}</span>
              <span className="block text-sm text-gray-600 dark:text-gray-400">ساعت {formatDetailDate(event.startTime).timePart}{event.endTime ? ` ${formatEnd(event.startTime, event.endTime)}` : ''}</span>
            </dd>
          ) : <dd className="font-semibold text-gray-900 dark:text-gray-100">{fuzzyTimeLabel(event.fuzzyTime) || 'زمان نامشخص'}</dd>}
        </div>
      </div>
      <div className="flex items-start gap-3">
        <MapPin className="w-5 h-5 mt-0.5 shrink-0 text-brand-600 dark:text-brand-300" />
        <div className="min-w-0">
          <dt className="sr-only">{getFieldLabel('address', 'مکان برگزاری')}</dt>
          <dd>
            <span dir="auto" className="block font-semibold text-gray-900 dark:text-gray-100 leading-7">{place}</span>
            {event.city && !place.includes(event.city) && <span className="block text-sm text-gray-600 dark:text-gray-400">{event.city}</span>}
            {mapLat !== null && mapLng !== null && (
              <button onClick={() => setIsMapModalOpen(true)} className="inline-flex items-center gap-1 min-h-[36px] text-sm font-medium text-brand-700 dark:text-brand-300 hover:underline">
                <Map className="w-4 h-4" /> روی نقشه
              </button>
            )}
          </dd>
        </div>
      </div>
      <div className="flex items-start gap-3">
        <Wallet className="w-5 h-5 mt-0.5 shrink-0 text-brand-600 dark:text-brand-300" />
        <div>
          <dt className="sr-only">{getFieldLabel('cost', 'هزینه شرکت')}</dt>
          <dd className="font-semibold text-gray-900 dark:text-gray-100"><PriceWidget cost={event.cost} currency={event.currency} /></dd>
        </div>
      </div>
    </dl>
  );

  const hosts = [{ id: event.organizerId, name: event.organizer?.name || 'مجری رویداد', role: 'برگزارکننده' }, ...(event.coOrganizers || []).map(co => ({ id: co.id, name: co.name, role: 'همکار' }))];

  return (
    <>
    <div ref={containerRef} className="fixed inset-0 page-bg z-[100] overflow-y-auto flex flex-col animate-in slide-in-from-bottom-full duration-300" dir="rtl">
      <div className="sticky top-0 z-50 sheet border-b pt-[env(safe-area-inset-top)]">
        <div className="max-w-6xl mx-auto w-full h-14 px-3 md:px-5 flex items-center justify-between">
          <button onClick={onBack} aria-label="بازگشت" className={iconButton}><ArrowRight className="w-5 h-5" /></button>
          <div className="flex items-center gap-1">
            <button onClick={handleReport} aria-label="گزارش تخلف" title="گزارش تخلف" className={iconButton}><Flag className="w-5 h-5" /></button>
            <button onClick={handleShare} aria-label="اشتراک‌گذاری" title="اشتراک‌گذاری" className={iconButton}><Share2 className="w-5 h-5" /></button>
            <button onClick={onToggleSave} aria-pressed={isSaved} aria-label={isSaved ? 'حذف از ذخیره‌ها' : 'ذخیره'} title={isSaved ? 'ذخیره شده' : 'ذخیره'} className={iconButton}>
              <Bookmark className={`w-5 h-5 ${isSaved ? 'fill-brand-600 text-brand-600 dark:fill-brand-400 dark:text-brand-400' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto w-full px-4 md:px-6 py-4 md:py-6 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-8 lg:items-start">
      <div className="max-w-2xl mx-auto w-full lg:max-w-none">
        {event.imageUrl ? (
          <button type="button" aria-label="بزرگ‌نمایی تصویر" onClick={() => { setActiveModalImage(event.imageUrl || null); setIsImageModalOpen(true); }} className="block w-full">
            <Cover src={event.imageUrl} alt={event.title} tags={event.tags} bgIcon={event.bgIcon} className="w-full aspect-video rounded-2xl" iconClassName="w-16 h-16" />
          </button>
        ) : <Cover tags={event.tags} bgIcon={event.bgIcon} className="w-full h-32 sm:h-44 rounded-2xl" iconClassName="w-14 h-14" />}

        <div className="mt-5 mb-6 space-y-3">
          {event.tags && event.tags.length > 0 && <p className="text-sm text-gray-500">{event.tags.map(tag => tag.replace('#', '')).join(' · ')}</p>}
          <h1 className="text-2xl md:text-3xl font-bold leading-snug text-gray-900 dark:text-gray-100">{event.title}</h1>
          <VibeChips vibes={event.vibes} max={4} />
          <div className="flex flex-wrap gap-x-5 gap-y-1 -mx-2">
            {hosts.map(host => (
              <button type="button" key={host.id} onClick={() => onOrganizerClick?.(host.id)} className="flex items-center gap-2.5 text-right p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-white/5">
                <Avatar name={host.name} className="w-10 h-10" />
                <span>
                  <span className="block text-sm font-semibold text-gray-900 dark:text-gray-100">{host.name}</span>
                  <span className="block text-xs text-gray-500">{host.role}</span>
                </span>
              </button>
            ))}
          </div>
        </div>

        {isCancelled && (
          <div role="status" className="mb-6 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 p-4 text-sm text-red-800 dark:text-red-300">
            <b>این رویداد لغو شده.</b>{(event as any).cancelReason && <> دلیل: {(event as any).cancelReason}</>}
            {event.cost > 0 && !event.ticketUrl && <span className="block mt-1">پول بلیتت بدون درخواست برمی‌گرده.</span>}
          </div>
        )}
        {!isCancelled && (event as any).postponedFrom && (
          <div role="status" className="mb-6 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 p-4 text-sm text-amber-900 dark:text-amber-200">
            <b>زمان این رویداد عوض شده.</b> زمان قبلی: {formatEventDate((event as any).postponedFrom)}.{(event as any).cancelReason && <> {(event as any).cancelReason}</>}
          </div>
        )}

        {facts && <div className="lg:hidden card border rounded-2xl p-4 mb-8">{facts}</div>}

        <div>
          <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-2">درباره برنامه</h2>
          <p className="whitespace-pre-wrap leading-8 text-gray-700 dark:text-gray-300">{event.description || 'برگزارکننده هنوز توضیحی ننوشته.'}</p>
          {(website || socials.length > 0) && (
            <div className="flex flex-wrap gap-x-5 mt-3">
              {[...(website ? [{ label: 'وب‌سایت', url: website }] : []), ...socials].map(link => (
                <a key={link.label} href={link.url!} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 min-h-[40px] text-sm font-medium text-brand-700 dark:text-brand-300 hover:underline">
                  <ExternalLink className="w-4 h-4" /> {link.label}
                </a>
              ))}
            </div>
          )}
        </div>

        <GoTogether eventId={event.id} />

        {similarEvents.length > 0 && (
          <section className="mt-8 mb-8" aria-label="اینا هم شاید خوشت بیاد">
            <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-3">اینا هم شاید خوشت بیاد</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {similarEvents.map(simEvent => (
                <button
                  key={simEvent.id}
                  className="text-right card rounded-2xl border p-2.5 flex items-center gap-3 hover:border-gray-300 dark:hover:border-white/20 group"
                  onClick={() => window.dispatchEvent(new CustomEvent('navToEvent', { detail: simEvent }))}
                >
                  <Cover src={simEvent.imageUrl} tags={simEvent.tags} bgIcon={simEvent.bgIcon} className="w-16 h-16 rounded-xl shrink-0" iconClassName="w-6 h-6" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold text-sm text-gray-800 dark:text-gray-100 line-clamp-2 group-hover:text-brand-600 dark:group-hover:text-brand-300">{simEvent.title}</span>
                    <span className="block mt-1 text-xs text-gray-500 dark:text-gray-400 truncate">
                      {fuzzyTimeLabel(simEvent.fuzzyTime) || (simEvent.startTime ? formatDetailDate(simEvent.startTime).datePart : 'زمان نامشخص')} · {softPrice(simEvent.cost, simEvent.currency)}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        {nearbyPlaces.length > 0 && (
          <section className="mt-8 mb-8" aria-label="قبل یا بعدش کجا بریم؟">
            <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-3">قبل یا بعدش کجا بریم؟</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {nearbyPlaces.map(place => (
                <button
                  key={place.id}
                  className="text-right card rounded-2xl border p-2.5 flex items-center gap-3 hover:border-gray-300 dark:hover:border-white/20"
                  onClick={() => window.dispatchEvent(new CustomEvent('navToPlace', { detail: place }))}
                >
                  <Cover src={place.imageUrl} kind="place" className="w-16 h-16 rounded-xl shrink-0" iconClassName="w-6 h-6" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="font-bold text-sm text-gray-800 dark:text-gray-100 truncate">{place.name}</span>
                      {place.timingTag && <span className="text-xs font-bold px-2 py-0.5 rounded-full soft text-gray-700 dark:text-gray-300 shrink-0">{place.timingTag}</span>}
                    </span>
                    <span className="block text-xs text-gray-500 dark:text-gray-400 truncate mt-0.5">{placeTypeLabel(place.type)}{place.distance != null ? ` · ${pNum(Math.round(place.distance * 10) / 10)} کیلومتر` : ''}</span>
                    <span className="flex items-center gap-1 text-xs text-gray-600 dark:text-gray-300 mt-0.5"><Clock className="w-3.5 h-3.5" /> {hoursLabel(place.workingHours) || 'ساعت کاری نامشخص'}</span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        {event.advancedDetails && (event.advancedDetails as any).cinemas && (event.advancedDetails as any).cinemas.length > 0 && (
          <div className="mt-8">
            <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-4 flex items-center gap-2">
              <Ticket className="w-5 h-5 text-brand-600 dark:text-brand-300" />
              سینماها و سانس‌های اکران
            </h2>
            <div className="space-y-4">
              {(event.advancedDetails as any).cinemas.map((cinema: any, idx: number) => (
                <div key={idx} className="card border rounded-2xl overflow-hidden shadow-sm">
                  <div className="px-5 py-4 soft border-b border-gray-100 dark:border-white/5 flex items-center gap-3">
                    <div className="bg-white dark:bg-black/20 p-2 rounded-xl shadow-sm">
                      <MapPin className="w-5 h-5 text-brand-600 dark:text-brand-300" />
                    </div>
                    <div>
                      <h3 className="font-bold text-gray-900 dark:text-gray-100">{cinema.name}</h3>
                      {cinema.address && <p className="text-xs text-gray-500 mt-1">{cinema.address}</p>}
                    </div>
                  </div>
                  <div className="p-5">
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                      {(cinema.showtimes || []).map((st: any, sIdx: number) => { const buy = cleanUrl(st.ticketUrl) || cleanUrl(event.ticketUrl); return (
                        <a 
                          key={sIdx}
                          href={buy || undefined}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex flex-col items-center justify-center p-3 rounded-xl border border-brand-100 dark:border-brand-900/30 bg-brand-50/50 dark:bg-brand-900/10 hover:bg-brand-50 dark:hover:bg-brand-900/30 hover:border-brand-300 dark:hover:border-brand-700 transition-all group"
                        >
                          <span className="text-xs text-gray-500 dark:text-gray-400 mb-1">{st.date}</span>
                          <span className="text-lg font-bold text-brand-700 dark:text-brand-300 mb-2">{st.time}</span>
                          {buy && <span className="text-xs font-semibold bg-brand-600 text-white dark:bg-brand-700 dark:text-white px-3 py-1.5 rounded-xl w-full text-center flex items-center justify-center gap-1 opacity-90 group-hover:opacity-100 transition-opacity">
                            خرید بلیت
                            <ExternalLink className="w-3 h-3" />
                          </span>}
                        </a>
                      ); })}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {event.advancedDetails && Object.keys(event.advancedDetails).filter(k => {
          if (isRetiredField(k)) return false;
          const v = (event.advancedDetails as any)[k];
          if (!v) return false;
          if (typeof v === 'string') return true;
          if (typeof v === 'object' && v.hasFeature !== undefined) return true;
          return false;
        }).length > 0 && (
          <div className="mt-8">
            <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-4">توضیحات تخصصی رویداد</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {Object.entries(event.advancedDetails).filter(([key, v]) => {
                if (!v || isRetiredField(key)) return false;
                if (typeof v === 'string') return true;
                if (typeof v === 'object' && (v as any).hasFeature !== undefined) return true;
                return false;
              }).map(([key, value]) => {
                let displayValue = '';
                if (typeof value === 'string') {
                  displayValue = value;
                } else {
                  const v = value as any;
                  if (v.hasFeature === false) {
                    displayValue = 'ندارد';
                  } else {
                    const parts = [];
                    if (v.option && v.option !== 'سایر') parts.push(v.option);
                    if (v.description) parts.push(v.description);
                    displayValue = parts.length > 0 ? parts.join(' - ') : 'دارد';
                  }
                }
                
                return (
                  <div key={key} className="soft border border-gray-100 dark:border-white/5 p-3 rounded-xl flex items-start gap-3">
                    <div className="mt-0.5 text-brand-600 dark:text-brand-300 bg-brand-50 dark:bg-white/5 p-1.5 rounded-xl shrink-0">
                      <Info className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-gray-500 dark:text-gray-400 mb-1">{advancedFieldsConfig.find(f => f.name === key)?.label || advancedLabels[key] || key}</h4>
                      <p className="text-sm font-medium text-gray-800 dark:text-gray-200 leading-relaxed">{displayValue}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Gallery Section */}
        {event.galleryUrls && event.galleryUrls.length > 0 && (
          <div className="mt-8 mb-4">
            <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-4">گالری تصاویر رویداد</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {event.galleryUrls.map((url, i) => (
                <button type="button" key={i} aria-label={`بزرگ‌نمایی تصویر ${pNum(i + 1)}`} onClick={() => { setActiveModalImage(url); setIsImageModalOpen(true); }} className="rounded-xl overflow-hidden aspect-[4/3] bg-brand-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 relative group cursor-pointer">
                  <img 
                    src={url} 
                    alt={`تصویر گالری ${pNum(i + 1)}`}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-colors duration-300"></div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <aside className="hidden lg:block sticky top-20 card border rounded-2xl p-5 space-y-5">
        {facts}
        <div>{action}</div>
      </aside>
      </div>

      {/* Phones and tablets: the action stays at the bottom. Wide screens have it beside the text. */}
      <div className="lg:hidden sticky bottom-0 w-full px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sheet border-t z-50 mt-auto">
        <div className="max-w-2xl mx-auto w-full flex items-center gap-4">
          {showPrice && <span className="shrink-0 text-base font-bold text-gray-900 dark:text-gray-100">{softPrice(event.cost, event.currency)}</span>}
          <div className="flex-1 min-w-0">{action}</div>
        </div>
      </div>

      {isMapModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setIsMapModalOpen(false)}>
          <div 
            className="w-full max-w-lg sheet rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[80vh]" 
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 border-b border-gray-100 dark:border-white/10">
              <h3 className="font-bold text-gray-900 dark:text-gray-100">مکان روی نقشه</h3>
              <button 
                onClick={() => setIsMapModalOpen(false)}
                aria-label="بستن نقشه"
                className="p-1.5 rounded-xl hover:bg-gray-100 dark:hover:bg-white/10 text-gray-500 dark:text-gray-400 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            {mapLat != null && mapLng != null ? (
              <div className="flex-1 w-full soft min-h-[300px] relative z-0">
                <Suspense fallback={<div className="min-h-[300px]" />}>
                  <MiniMap lat={mapLat} lng={mapLng} fallback={<p className="p-6 text-sm text-gray-600 dark:text-gray-300">{event.location?.address || (event as any).address || 'نقشه الان باز نمی‌شه.'}</p>} />
                </Suspense>
              </div>
            ) : (
              <p className="p-6 text-sm text-gray-600 dark:text-gray-300">{event.location?.address || (event as any).address}</p>
            )}

            <div className="p-4 soft border-t border-gray-100 dark:border-white/10">
              <NavigationLinks lat={mapLat} lng={mapLng} query={event.location?.address || (event as any).address} />
            </div>
          </div>
        </div>
      )}

      {isImageModalOpen && (activeModalImage || event.imageUrl) && (
        <div className="fixed inset-0 z-[110] flex flex-col items-center justify-center p-4 bg-black/90 backdrop-blur-sm" onClick={() => setIsImageModalOpen(false)}>
          <button 
            onClick={() => setIsImageModalOpen(false)}
            aria-label="بستن تصویر"
            className="absolute top-4 left-4 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors z-10"
          >
            <X className="w-6 h-6" />
          </button>
          <div className="flex flex-col items-center flex-1 justify-center max-h-[calc(100vh-120px)] w-full">
            <img 
              src={activeModalImage || event.imageUrl} 
              alt={event.title}
              className="max-w-full max-h-full object-contain rounded-xl"
              onClick={(e) => e.stopPropagation()}
            />
            <p className="text-white mt-4 text-lg font-bold text-center shrink-0" onClick={(e) => e.stopPropagation()}>
              {event.title}
            </p>
          </div>

          {/* Thumbnails */}
          <div className="h-20 w-full mt-4 flex justify-center gap-2 overflow-x-auto shrink-0 pb-2" onClick={(e) => e.stopPropagation()}>
            {[event.imageUrl, ...(event.galleryUrls || [])].filter(Boolean).map((url, idx) => (
              <button type="button" key={idx} aria-label={`تصویر ${pNum(idx + 1)}`} onClick={() => setActiveModalImage(url!)} className="h-full shrink-0">
              <img 
                src={url}
                alt=""
                className={`h-full w-auto aspect-square object-cover rounded-xl cursor-pointer border-2 transition-all ${
                  (activeModalImage || event.imageUrl) === url ? 'border-brand-500 scale-105 opacity-100' : 'border-transparent opacity-50 hover:opacity-100'
                }`}
              />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
    </>
  );
}
