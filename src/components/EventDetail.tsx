import { apiFetch, showToast } from '../lib/apiClient';
import { fieldLabels } from '../lib/eventFields';
import { eventTimeLabel, externalUrl, persianDateParts } from '../lib/format';
import { formatWorkingHours, isOpenAt } from '../lib/schedule';
import { placeTypeLabel } from '../lib/placeTypes';
import { useDismiss } from '../lib/useDismiss';
import { Avatar } from './Avatar';
import React, { useState } from 'react';
import { Event } from '../types';
import { ArrowRight, MapPin, Map, Calendar, Clock, DollarSign, Share2, Heart, Tag, Ticket, ExternalLink, CheckCircle, X, Info, Sparkles } from 'lucide-react';
import { getEventBackgroundIcon } from '../lib/icons';
import { PriceWidget } from './PriceWidget';

interface EventDetailProps {
  isSaved: boolean;
  onToggleSave: () => void;
  event: Event;
  onBack: () => void;
  onBuyTicket: (event: Event) => void;
  onRsvp: (event: Event) => void;
  onEventClick: (event: Event) => void;
  onPlaceClick: (place: any) => void;
  isRsvp?: boolean;
  onOrganizerClick?: (organizerId: number) => void;
}


const HALF_HOUR = 30 * 60 * 1000;

/** Suggests a visit when a place is open within two hours after or before the event. */
function visitSuggestion(event: Event, place: { workingHours?: string; holidays?: string }): string | null {
  if (!event.startTime) return null;
  const start = new Date(event.startTime).getTime();
  const end = event.endTime ? new Date(event.endTime).getTime() : start + 4 * HALF_HOUR;
  const opensNear = (time: number, direction: 1 | -1) =>
    [1, 2, 3, 4].some((n) => isOpenAt(place.workingHours, place.holidays, new Date(time + direction * n * HALF_HOUR)));
  if (opensNear(end, 1)) return 'بعدش بریم';
  return opensNear(start, -1) ? 'قبلش بریم' : null;
}

export function EventDetail({ event, onBack, onBuyTicket, isSaved, onToggleSave, onRsvp, isRsvp, onOrganizerClick, onEventClick, onPlaceClick }: EventDetailProps) {

  const [advancedFieldsConfig, setAdvancedFieldsConfig] = React.useState<any[]>([]);
  const [basicFieldsConfig, setBasicFieldsConfig] = React.useState<any[]>([]);
  
  React.useEffect(() => {
    apiFetch('/api/settings')
      .then(res => res.json())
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
  const [isImageModalOpen, setIsImageModalOpen] = useState(false);
  const [activeModalImage, setActiveModalImage] = useState<string | null>(null);
  const [similarEvents, setSimilarEvents] = useState<Event[]>([]);
  const [nearbyPlaces, setNearbyPlaces] = useState<any[]>([]);

  useDismiss(() => setIsMapModalOpen(false), isMapModalOpen);
  useDismiss(() => setIsImageModalOpen(false), isImageModalOpen);

  const containerRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [event.id]);

  React.useEffect(() => {
    apiFetch(`/api/events/${event.id}/similar`)
      .then(res => res.json())
      .then(data => {
        if (data && data.data) {
          setSimilarEvents(data.data);
        }
      })
      .catch(console.error);

    apiFetch(`/api/events/${event.id}/nearby-places`)
      .then(res => res.json())
      .then(data => {
        if (data && data.data) {
          // Only places that are open around the event are worth suggesting.
          setNearbyPlaces(
            data.data
              .map((p: any) => ({ ...p, timingTag: visitSuggestion(event, p) }))
              .filter((p: any) => p.timingTag !== null)
          );
        }
      })
      .catch(console.error);
  }, [event.id]);
  
  const getFieldLabel = (name: string, defaultLabel: string) => {
    return basicFieldsConfig.find(f => f.name === name)?.label || defaultLabel;
  };
  
  const handleShare = async () => {
    const url = `${window.location.origin}/?event=${event.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: event.title, text: event.description, url });
      } else {
        await navigator.clipboard.writeText(url);
        showToast('لینک رویداد کپی شد', 'success');
      }
    } catch (err) {
      // Closing the share sheet is not an error.
      if ((err as Error).name !== 'AbortError') showToast('اشتراک‌گذاری انجام نشد.', 'error');
      return;
    }
    try {
      const res = await apiFetch('/api/interactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventId: event.id, type: 'SHARE' }),
      });
      if (res.ok && (await res.json()).pointsAwarded > 0) showToast('۵۰ امتیاز بابت اشتراک‌گذاری رویداد دریافت کردید!', 'success');
    } catch (err) {
      console.error(err);
    }
  };

  const date = persianDateParts(event.startTime);
  const isPast = !!event.startTime && new Date(event.endTime ?? new Date(event.startTime).getTime() + 6 * HALF_HOUR) < new Date();
  const closed = event.status === 'CANCELLED' ? 'این رویداد لغو شده است.'
    : event.status === 'DRAFT' ? 'این رویداد فعلا منتشر نشده است.'
      : isPast ? 'این رویداد برگزار شده است.' : null;
  const isCinema = event.tags?.includes('سینما');

  return (
    <>
    <div ref={containerRef} className="fixed inset-0 bg-gradient-to-br from-teal-50/95 via-white to-cyan-50/95 dark:from-surface dark:via-surface dark:to-surface z-[100] overflow-y-auto flex flex-col animate-in slide-in-from-bottom-full duration-300" dir="rtl">
      {/* Header Image & Actions */}
      {event.imageUrl ? (
        <div className="relative h-72 sm:h-96 bg-white dark:bg-surface flex-shrink-0 overflow-hidden">
          <img 
            onClick={() => { setActiveModalImage(event.imageUrl || null); setIsImageModalOpen(true); }}
            loading="lazy" 
            src={event.imageUrl} 
            alt={event.title} 
            className="w-full h-full object-cover cursor-pointer" 
            style={{ 
              maskImage: 'linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.8) 45%, rgba(0,0,0,0) 100%)', 
              WebkitMaskImage: 'linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.8) 45%, rgba(0,0,0,0) 100%)' 
            }} 
          />
          
          {/* Top actions */}
          <div className="absolute top-0 left-0 right-0 p-4 flex justify-between items-center bg-gradient-to-b from-black/60 via-black/20 to-transparent z-10">
            <button aria-label="بازگشت" 
              onClick={onBack}
              className="w-10 h-10 bg-black/40 backdrop-blur-md rounded-full flex items-center justify-center text-white hover:bg-black/60 transition-colors border border-white/10"
            >
              <ArrowRight className="w-5 h-5" />
            </button>
            
            <div className="flex items-center gap-2">
              <button aria-label="اشتراک‌گذاری" 
                onClick={handleShare}
                className="w-10 h-10 bg-black/40 backdrop-blur-md rounded-full flex items-center justify-center text-white hover:bg-black/60 transition-colors border border-white/10"
              >
                <Share2 className="w-5 h-5" />
              </button>
              <button aria-label="نشان کردن" 
                onClick={onToggleSave}
                className="w-10 h-10 bg-black/40 backdrop-blur-md rounded-full flex items-center justify-center text-white hover:bg-black/60 transition-colors border border-white/10"
              >
                <Heart className={`w-5 h-5 ${isSaved ? 'fill-red-500 text-red-500' : ''}`} />
              </button>
            </div>
          </div>

          {/* Bottom fade out gradient */}
          <div className="absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-white via-white/80 to-transparent dark:from-surface dark:via-surface/80 dark:to-transparent pointer-events-none z-10" />
        </div>
      ) : (
        <div className="flex justify-between items-center p-4 sticky top-0 z-50">
          <button aria-label="بازگشت" 
            onClick={onBack}
            className="w-10 h-10 bg-white/90 dark:bg-surface-2 rounded-full flex items-center justify-center text-gray-800 dark:text-gray-200 hover:text-black dark:hover:text-white hover:bg-gray-100 dark:hover:bg-white/10 transition-colors shadow-sm"
          >
            <ArrowRight className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2">
            <button aria-label="اشتراک‌گذاری" 
              onClick={handleShare}
              className="w-10 h-10 bg-white/90 dark:bg-surface-2 rounded-full flex items-center justify-center text-gray-800 dark:text-gray-200 hover:text-black dark:hover:text-white hover:bg-gray-100 dark:hover:bg-white/10 transition-colors shadow-sm"
            >
              <Share2 className="w-5 h-5" />
            </button>
            <button aria-label="نشان کردن" 
              onClick={onToggleSave}
              className="w-10 h-10 bg-white/90 dark:bg-surface-2 rounded-full flex items-center justify-center text-gray-800 dark:text-gray-200 hover:text-black dark:hover:text-white hover:bg-gray-100 dark:hover:bg-white/10 transition-colors shadow-sm"
            >
              <Heart className={`w-5 h-5 ${isSaved ? 'fill-red-500 text-red-500' : ''}`} />
            </button>
          </div>
        </div>
      )}

      {/* Content */}
      <div className={`flex-1 px-5 md:px-10 pb-10 relative z-20 max-w-5xl mx-auto w-full ${event.imageUrl ? '-mt-20 pt-2' : 'py-6 md:py-10'}`}>
        <div className="flex flex-wrap gap-2 mb-4">
          {event.tags && event.tags.map((tag, i) => (
            <span key={i} className="inline-flex items-center gap-1 text-xs font-medium text-teal-600 dark:text-accent bg-teal-600/10 dark:bg-accent/10 px-2.5 py-1 rounded-full">
              <Tag className="w-3 h-3" />
              {tag.replace('#', '')}
            </span>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 mb-4">
          <div 
            className="flex items-center gap-3 cursor-pointer hover:bg-gray-50 dark:hover:bg-white/5 p-2 rounded-xl transition-colors"
            onClick={() => onOrganizerClick && onOrganizerClick(event.organizerId)}
          >
            <Avatar id={event.organizerId} name={event.organizer?.name} className="w-12 h-12" />
            <div className="flex flex-col">
              <span className="text-xs text-gray-600 dark:text-gray-400">برگزارکننده اصلی</span>
              <span className="font-bold text-gray-900 dark:text-gray-100 text-sm">{event.organizer?.name || 'برگزارکننده'}</span>
            </div>
          </div>
          
          {event.coOrganizerIds && event.coOrganizerIds.length > 0 && event.coOrganizerIds.map(coId => (
            <div 
              key={coId}
              className="flex items-center gap-3 cursor-pointer hover:bg-gray-50 dark:hover:bg-white/5 p-2 rounded-xl transition-colors"
              onClick={() => onOrganizerClick && onOrganizerClick(coId)}
            >
              <Avatar id={coId} className="w-10 h-10" />
              <div className="flex flex-col">
                <span className="text-xs text-gray-600 dark:text-gray-400">همکار</span>
              </div>
            </div>
          ))}
        </div>
                {event.city && (
          <div className="flex items-center gap-1 mb-2 text-teal-600 dark:text-accent font-bold text-sm bg-teal-50 dark:bg-accent/10 w-fit px-3 py-1 rounded-full border border-teal-200 dark:border-accent/20">
            <MapPin className="w-4 h-4" />
            {event.city}
          </div>
        )}
        <h1 className="text-2xl sm:text-3xl font-bold text-olive dark:text-gray-100 mb-6 leading-tight">{event.title}</h1>
        {closed && (
          <p role="status" className="mb-6 p-4 rounded-2xl font-bold text-sm bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300">{closed}</p>
        )}

        <div className="space-y-5 mb-8">
          {!isCinema && <div className="flex items-start gap-4 p-4 rounded-2xl bg-gray-100 dark:bg-surface-2 border border-gray-200 dark:border-white/10">
            <div className="w-12 h-12 bg-white dark:bg-surface rounded-xl shadow-sm flex items-center justify-center flex-shrink-0 text-teal-600 dark:text-accent">
              <Calendar className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-bold text-olive dark:text-gray-100 mb-1">تاریخ و زمان</h3>
              {date ? <><p className="text-sm text-gray-700 dark:text-gray-300 font-medium">{date.datePart}</p>{date.timePart && <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">ساعت {date.timePart}</p>}</> : <p className="text-sm text-gray-700 dark:text-gray-300 font-medium">{eventTimeLabel(event)}</p>}
            </div>
          </div>}
          {!isCinema && <div className="flex items-start gap-4 p-4 rounded-2xl bg-gray-100 dark:bg-surface-2 border border-gray-200 dark:border-white/10">
            <div className="w-12 h-12 bg-white dark:bg-surface rounded-xl shadow-sm flex items-center justify-center flex-shrink-0 text-teal-600 dark:text-accent">
              <MapPin className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-bold text-olive dark:text-gray-100 mb-1">{getFieldLabel('address', 'مکان برگزاری')}</h3>
              <div className="flex items-start gap-2">
                <p dir="auto" className="text-sm text-gray-700 dark:text-gray-300 font-medium leading-relaxed mt-0.5">{event.location?.address || event.address || 'مکان نامشخص'}</p>
                {((event.location?.lat && event.location?.lng) || (event.lat && event.lng)) && (
                  <button 
                    onClick={() => setIsMapModalOpen(true)}
                    className="inline-flex items-center gap-1.5 bg-teal-50 dark:bg-accent/10 hover:bg-teal-100 dark:hover:bg-accent/20 text-teal-700 dark:text-accent px-2.5 py-1 rounded-lg transition-colors text-xs font-bold shrink-0 cursor-pointer"
                    title="مشاهده روی نقشه"
                  >
                    <Map className="w-3.5 h-3.5" />
                    روی نقشه
                  </button>
                )}
              </div>
            </div>
          </div>}
          {!isCinema && <div className="flex items-start gap-4 p-4 rounded-2xl bg-gray-100 dark:bg-surface-2 border border-gray-200 dark:border-white/10">
            <div className="w-12 h-12 bg-white dark:bg-surface rounded-xl shadow-sm flex items-center justify-center flex-shrink-0 text-teal-600 dark:text-accent">
              <DollarSign className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-bold text-olive dark:text-gray-100 mb-1">{getFieldLabel('cost', 'هزینه شرکت')}</h3>
              <div className="text-sm text-gray-700 dark:text-gray-300 font-medium"><PriceWidget cost={event.cost} currency={event.currency} /></div>
            </div>
          </div>}
        </div>

        <div>
          <h2 className="text-lg font-bold text-olive dark:text-gray-100 mb-3">درباره رویداد</h2>
          <div className="prose prose-sm text-gray-700 dark:text-gray-300 leading-loose">
            
            <div className="flex gap-4 mt-6">
              {(event.website || event.instagram || event.telegram || event.twitter) && (
                <div className="flex flex-wrap gap-3 w-full bg-gray-50 dark:bg-white/5 p-4 rounded-2xl border border-gray-100 dark:border-white/10">
                  {event.website && (
                    <a href={externalUrl(event.website)} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-sm font-medium text-gray-600 dark:text-gray-400 hover:text-teal-600 dark:hover:text-accent transition-colors">
                      <ExternalLink className="w-4 h-4" />
                      وب‌سایت
                    </a>
                  )}
                  {event.instagram && (
                    <a href={`https://instagram.com/${event.instagram.replace('@', '')}`} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-sm font-medium text-gray-600 dark:text-gray-400 hover:text-pink-600 transition-colors">
                      <span className="font-sans">@</span>
                      اینستاگرام
                    </a>
                  )}
                  {event.telegram && (
                    <a href={`https://t.me/${event.telegram.replace('@', '')}`} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-sm font-medium text-gray-600 dark:text-gray-400 hover:text-blue-500 transition-colors">
                      <span className="font-sans">@</span>
                      تلگرام
                    </a>
                  )}
                  {event.twitter && (
                    <a href={`https://twitter.com/${event.twitter.replace('@', '')}`} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-sm font-medium text-gray-600 dark:text-gray-400 hover:text-blue-400 transition-colors">
                      <span className="font-sans">@</span>
                      توییتر
                    </a>
                  )}
                </div>
              )}
            </div>

            {event.description ? (
              <p className="whitespace-pre-wrap">{event.description}</p>
            ) : (
              <p className="italic text-gray-600 dark:text-gray-400">توضیحاتی برای این رویداد ثبت نشده است.</p>
            )}
          </div>
        </div>

        {similarEvents.length > 0 && (
          <div className="mt-8 mb-8 bg-gray-50 dark:bg-white/5 p-6 rounded-3xl border border-gray-100 dark:border-white/5">
            <h2 className="text-lg font-bold text-gray-800 dark:text-gray-100 mb-4 flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-teal-600 dark:text-accent" />
              رویدادهای مشابه پیشنهادی
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {similarEvents.map(simEvent => (
                <div 
                  key={simEvent.id}
                  className="bg-white dark:bg-surface-2 rounded-2xl border border-gray-100 dark:border-white/10 overflow-hidden cursor-pointer hover:border-teal-500/50 transition-colors group flex"
                  onClick={() => onEventClick(simEvent)}
                >
                  <div className="w-1/3 min-h-[100px] relative">
                     {simEvent.imageUrl ? (
                        <img src={simEvent.imageUrl} alt={simEvent.title} className="w-full h-full object-cover" />
                     ) : (
                        getEventBackgroundIcon(simEvent.bgIcon, simEvent.tags || [], false)
                     )}
                  </div>
                  <div className="p-3 w-2/3 flex flex-col justify-center">
                    <h4 className="font-bold text-sm text-gray-800 dark:text-gray-100 line-clamp-2 group-hover:text-teal-600 dark:group-hover:text-accent transition-colors">{simEvent.title}</h4>
                    <div className="flex items-center gap-1.5 mt-2 text-xs text-gray-500 dark:text-gray-400">
                      <Calendar className="w-3.5 h-3.5" />
                      <span className="truncate">{eventTimeLabel(simEvent)}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {nearbyPlaces.length > 0 && (
          <div className="mt-8 mb-8 bg-orange-50 dark:bg-white/5 p-6 rounded-3xl border border-orange-100 dark:border-white/5">
            <h2 className="text-lg font-bold text-gray-800 dark:text-gray-100 mb-4 flex items-center gap-2">
              <MapPin className="w-5 h-5 text-orange-500 dark:text-accent" />
              پاتوق‌های نزدیک (پیشنهادی)
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {nearbyPlaces.map(place => (
                <div 
                  key={place.id}
                  className="bg-white dark:bg-surface-2 rounded-2xl border border-gray-100 dark:border-white/10 overflow-hidden group relative cursor-pointer hover:border-teal-500/50 transition-colors"
                  onClick={() => onPlaceClick(place)}
                >
                  <div className="absolute top-3 left-3 z-10">
                    <span className={`text-xs font-bold px-2.5 py-1.5 rounded-full text-white shadow-lg backdrop-blur-sm border border-white/20 ${place.timingTag === 'بعدش بریم' ? 'bg-orange-500/90 dark:bg-accent/90 dark:text-surface' : 'bg-teal-500/90 dark:bg-[#a855f7]/90 dark:text-white'}`}>
                      {place.timingTag}
                    </span>
                  </div>
                  <div className="h-32 relative">
                    {place.imageUrl ? (
                      <img src={place.imageUrl} alt={place.name} className="w-full h-full object-cover brightness-95" />
                    ) : (
                      <div className="w-full h-full bg-gray-100 dark:bg-white/5 flex items-center justify-center">
                        <MapPin className="w-8 h-8 text-gray-300 dark:text-gray-600" />
                      </div>
                    )}
                  </div>
                  <div className="p-4">
                    <h4 className="font-bold text-gray-800 dark:text-gray-100 mb-1">{place.name}</h4>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mb-2 truncate">{[placeTypeLabel(place.type), place.address].filter(Boolean).join(' • ')}</p>
                    <div className="flex items-center justify-between text-xs text-gray-600 dark:text-gray-300">
                      <div className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        <span>{formatWorkingHours(place.workingHours, place.holidays) || 'ساعت کاری نامشخص'}</span>
                      </div>
                      <div className="flex items-center gap-1 font-medium text-orange-500 dark:text-accent">
                        <span>{Math.round(place.distance * 10) / 10} کیلومتر</span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {event.advancedDetails && (event.advancedDetails as any).cinemas && (event.advancedDetails as any).cinemas.length > 0 && (
          <div className="mt-8">
            <h2 className="text-lg font-bold text-olive dark:text-gray-100 mb-4 flex items-center gap-2">
              <Ticket className="w-5 h-5 text-teal-600 dark:text-accent" />
              سینماها و سانس‌های اکران
            </h2>
            <div className="space-y-4">
              {(event.advancedDetails as any).cinemas.map((cinema: any, idx: number) => (
                <div key={idx} className="bg-white dark:bg-surface border border-gray-100 dark:border-white/5 rounded-2xl overflow-hidden shadow-sm">
                  <div className="px-5 py-4 bg-gray-50 dark:bg-white/5 border-b border-gray-100 dark:border-white/5 flex items-center gap-3">
                    <div className="bg-white dark:bg-black/20 p-2 rounded-xl shadow-sm">
                      <MapPin className="w-5 h-5 text-rose-500" />
                    </div>
                    <div>
                      <h3 className="font-bold text-gray-900 dark:text-gray-100">{cinema.name}</h3>
                      {cinema.address && <p className="text-xs text-gray-500 mt-1">{cinema.address}</p>}
                    </div>
                  </div>
                  <div className="p-5">
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                      {cinema.showtimes.map((st: any, sIdx: number) => (
                        <a 
                          key={sIdx}
                          href={externalUrl(st.ticketUrl || event.ticketUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex flex-col items-center justify-center p-3 rounded-xl border border-teal-100 dark:border-teal-900/30 bg-teal-50/50 dark:bg-teal-900/10 hover:bg-teal-50 dark:hover:bg-teal-900/30 hover:border-teal-300 dark:hover:border-teal-700 transition-all group"
                        >
                          <span className="text-xs text-gray-500 dark:text-gray-400 mb-1">{st.date}</span>
                          <span className="text-lg font-bold text-teal-700 dark:text-accent mb-2">{st.time}</span>
                          <span className="text-xs font-bold bg-teal-600 text-white dark:bg-accent dark:text-black px-3 py-1.5 rounded-lg w-full text-center flex items-center justify-center gap-1 opacity-90 group-hover:opacity-100 transition-opacity">
                            خرید بلیت
                            <ExternalLink className="w-3 h-3" />
                          </span>
                        </a>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {event.advancedDetails && Object.keys(event.advancedDetails).filter(k => {
          const v = (event.advancedDetails as any)[k];
          if (!v) return false;
          if (typeof v === 'string') return true;
          if (typeof v === 'object' && v.hasFeature !== undefined) return true;
          return false;
        }).length > 0 && (
          <div className="mt-8">
            <h2 className="text-lg font-bold text-olive dark:text-gray-100 mb-4">توضیحات تخصصی رویداد</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {Object.entries(event.advancedDetails).filter(([_, v]) => {
                if (!v) return false;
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
                  <div key={key} className="bg-white dark:bg-surface-2 border border-gray-100 dark:border-white/5 p-3 rounded-xl flex items-start gap-3">
                    <div className="mt-0.5 text-teal-600 dark:text-accent bg-teal-50 dark:bg-white/5 p-1.5 rounded-lg shrink-0">
                      <Info className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-gray-500 dark:text-gray-400 mb-1">{advancedFieldsConfig.find(f => f.name === key)?.label || fieldLabels[key] || key}</h4>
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
            <h2 className="text-lg font-bold text-olive dark:text-gray-100 mb-4">گالری تصاویر رویداد</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {event.galleryUrls.map((url, i) => (
                <div key={i} onClick={() => { setActiveModalImage(url); setIsImageModalOpen(true); }} className="rounded-xl overflow-hidden aspect-[4/3] bg-teal-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 relative group cursor-pointer">
                  <img 
                    src={url} 
                    alt={`تصویر گالری ${i + 1}`}
                    className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-colors duration-300"></div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Undoing a registration stays possible after the event has closed. */}
      {(!closed || (isRsvp && event.cost === 0 && !isPast)) && (
      <div className="sticky bottom-0 w-full p-4 bg-white dark:bg-surface border-t border-gray-200 dark:border-white/10 shadow-[0_-4px_20px_rgba(0,0,0,0.05)] z-50 mt-auto">
        <div className="max-w-md mx-auto w-full">
        <button 
          onClick={() => event.cost > 0 || event.ticketUrl ? onBuyTicket(event) : onRsvp(event)}
          className={`w-full ${isRsvp ? 'bg-teal-600/20 dark:bg-accent/20 text-teal-600 dark:text-accent shadow-teal-600/5 dark:shadow-accent/5 hover:bg-teal-600/30 dark:hover:bg-accent/30' : 'bg-teal-600 dark:bg-accent text-white dark:text-black shadow-teal-600/20 dark:shadow-accent/20 hover:bg-teal-700 dark:hover:bg-accent-hover'} font-bold py-4 rounded-xl shadow-lg hover:shadow-xl transition-all flex items-center justify-center gap-2`}
        >
          {event.ticketUrl ? <ExternalLink className="w-5 h-5" /> : (isRsvp ? <CheckCircle className="w-5 h-5" /> : <Ticket className="w-5 h-5" />)}
          {event.ticketUrl ? 'تهیه بلیت از سایت رسمی' : (event.cost > 0 ? (isRsvp ? 'بلیت دارید — خرید دوباره' : 'خرید بلیت') : (isRsvp ? 'منم میرم (لغو)' : 'ثبت نام رایگان'))}
        </button>
        </div>
      </div>
      )}

      {isMapModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setIsMapModalOpen(false)}>
          <div 
            className="w-full max-w-lg bg-white dark:bg-surface rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[80vh]" 
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 border-b border-gray-100 dark:border-white/10">
              <h3 className="font-bold text-olive dark:text-gray-100">مکان روی نقشه</h3>
              <button aria-label="بستن" 
                onClick={() => setIsMapModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-white/10 text-gray-500 dark:text-gray-400 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="flex-1 w-full bg-gray-100 dark:bg-surface-2 min-h-[300px]">
              <iframe
                title="map"
                width="100%"
                height="100%"
                frameBorder="0"
                style={{ border: 0, minHeight: '300px' }}
                src={`https://maps.google.com/maps?q=${event.location?.lat || event.lat},${event.location?.lng || event.lng}&t=&z=15&ie=UTF8&iwloc=&output=embed`}
                allowFullScreen
              />
            </div>
            
            <div className="p-4 bg-gray-50 dark:bg-surface-2 border-t border-gray-100 dark:border-white/10">
              <a 
                href={`https://www.google.com/maps/search/?api=1&query=${event.location?.lat || event.lat},${event.location?.lng || event.lng}`}
                target="_blank"
                rel="noreferrer"
                className="w-full bg-teal-600 dark:bg-accent text-white dark:text-black font-bold py-3 rounded-xl shadow-lg hover:shadow-xl hover:bg-teal-700 dark:hover:bg-accent-hover transition-all flex items-center justify-center gap-2"
              >
                <Map className="w-5 h-5" />
                مسیریابی در نقشه خوان
              </a>
            </div>
          </div>
        </div>
      )}

      {isImageModalOpen && (activeModalImage || event.imageUrl) && (
        <div className="fixed inset-0 z-[110] flex flex-col items-center justify-center p-4 bg-black/90 backdrop-blur-sm" onClick={() => setIsImageModalOpen(false)}>
          <button aria-label="بستن" 
            onClick={() => setIsImageModalOpen(false)}
            className="absolute top-4 left-4 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors z-10"
          >
            <X className="w-6 h-6" />
          </button>
          <div className="flex flex-col items-center flex-1 justify-center max-h-[calc(100vh-120px)] w-full">
            <img 
              src={activeModalImage || event.imageUrl} 
              alt={event.title}
              className="max-w-full max-h-full object-contain rounded-lg"
              onClick={(e) => e.stopPropagation()}
            />
            <p className="text-white mt-4 text-lg font-bold text-center shrink-0" onClick={(e) => e.stopPropagation()}>
              {event.title}
            </p>
          </div>

          {/* Thumbnails */}
          <div className="h-20 w-full mt-4 flex justify-center gap-2 overflow-x-auto shrink-0 pb-2" onClick={(e) => e.stopPropagation()}>
            {[event.imageUrl, ...(event.galleryUrls || [])].filter(Boolean).map((url, idx) => (
              <img 
                key={idx}
                src={url}
                alt={`thumbnail ${idx}`}
                onClick={() => setActiveModalImage(url ?? null)}
                className={`h-full w-auto aspect-square object-cover rounded-md cursor-pointer border-2 transition-all ${
                  (activeModalImage || event.imageUrl) === url ? 'border-teal-500 scale-105 opacity-100' : 'border-transparent opacity-50 hover:opacity-100'
                }`}
              />
            ))}
          </div>
        </div>
      )}
    </div>
    </>
  );
}
