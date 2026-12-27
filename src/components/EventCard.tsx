import React from 'react';
import { Bookmark, ExternalLink, CheckCircle, MapPin, Sparkles, X } from 'lucide-react';
import { Event } from '../types';
import { useAppData } from '../lib/appData';
import { eventTimeLabel, formatDistance, haversineKm, pNum, softPrice } from '../lib/format';
import { isEventOver } from '../lib/time';
import { vibeTagLabel } from '../lib/moods';
import { Cover } from './Cover';

interface EventCardProps {
  event: Event;
  userLocation?: { lat: number; lng: number } | null;
  /** Shows a "not for me" button (the "for you" feed learns from it). */
  onDismiss?: (event: Event) => void;
}

export function EventCard({ event, userLocation, onDismiss }: EventCardProps) {
  const { isSaved, isGoing, toggleSave, attend, openEvent, recordView } = useAppData();
  const saved = isSaved(event.id);
  const going = isGoing(event.id);
  const lat = event.location?.lat ?? (event as any).lat;
  const lng = event.location?.lng ?? (event as any).lng;
  const distance = event.distance ?? (userLocation && lat != null && lng != null ? haversineKm(userLocation.lat, userLocation.lng, lat, lng) : null);
  const over = isEventOver(event);
  const cancelled = event.status === 'CANCELLED';
  const tags = Array.isArray(event.tags) ? event.tags : [];

  const open = () => { recordView(event); openEvent(event); };

  const place = event.location?.address || (event as any).address || event.city || 'مکان نامشخص';
  const far = formatDistance(distance);
  // One quiet line about what it is and who it suits.
  const about = [tags[0]?.replace('#', ''), ...(event.vibes || []).slice(0, 1).map(vibeTagLabel)].filter(Boolean).join(' · ');
  const seats = typeof event.seatsLeft === 'number' && event.seatsLeft <= 10 && !over && !cancelled && !event.ticketUrl ? event.seatsLeft : null;
  const paid = event.cost > 0 || !!event.ticketUrl;
  const round = 'w-10 h-10 rounded-full flex items-center justify-center bg-white/75 text-gray-900 border border-white/70 backdrop-blur-md shadow-md hover:bg-white/90 dark:bg-black/50 dark:text-white dark:border-white/15 dark:hover:bg-black/70';

  return (
    <article
      className="group card border rounded-2xl overflow-hidden cursor-pointer flex flex-col h-full animate-in fade-in"
      onClick={open}
      onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) open(); }}
      tabIndex={0}
      aria-label={event.title}
    >
      <div className="relative">
        <Cover src={event.imageUrl} tags={tags} bgIcon={event.bgIcon} className="w-full aspect-[16/10]" iconClassName="w-12 h-12" />
        <div className="absolute top-3 left-3 flex gap-2">
          {onDismiss && (
            <button onClick={(e) => { e.stopPropagation(); onDismiss(event); }} aria-label="علاقه ندارم" title="علاقه ندارم" className={round}>
              <X className="w-4 h-4" />
            </button>
          )}
          <button onClick={(e) => { e.stopPropagation(); toggleSave(event); }} aria-pressed={saved} aria-label={saved ? 'حذف از ذخیره‌ها' : 'ذخیره'} title={saved ? 'ذخیره شده' : 'ذخیره'} className={round}>
            <Bookmark className={`w-5 h-5 ${saved ? 'fill-brand-600 text-brand-600 dark:fill-brand-400 dark:text-brand-400' : ''}`} />
          </button>
        </div>
        {going && !over && !cancelled && (
          <span className="absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-full bg-white/85 text-emerald-800 border border-white/70 backdrop-blur-md dark:bg-black/60 dark:text-emerald-300 dark:border-white/15 px-2.5 py-1 text-xs font-medium shadow-md">
            <CheckCircle className="w-3.5 h-3.5" /> {paid ? 'بلیت داری' : 'میای'}
          </span>
        )}
      </div>

      <div className="p-4 flex flex-col flex-1">
        <p className="text-sm font-semibold text-brand-700 dark:text-brand-300 truncate">{eventTimeLabel(event as any)}</p>
        <h3 className="mt-1 text-base font-bold leading-7 text-gray-900 dark:text-gray-100 line-clamp-2">{event.title}</h3>
        <p className="mt-1 flex items-center gap-1 text-sm text-gray-600 dark:text-gray-400">
          <MapPin className="w-4 h-4 shrink-0 text-gray-400" />
          <span dir="auto" className="truncate text-right">{place}</span>
          {far && <span className="shrink-0">· {far}</span>}
        </p>
        {(event.reason || about) && (
          <p className="mt-2 flex items-start gap-1 text-xs leading-5 text-gray-500">
            {event.reason && <Sparkles className="w-3.5 h-3.5 shrink-0 mt-0.5" />}
            <span className="line-clamp-2">{event.reason || about}</span>
          </p>
        )}

        <div className="mt-auto pt-4 flex items-center justify-between gap-3">
          <span className="min-w-0">
            <span className="block text-base font-bold text-gray-900 dark:text-gray-100 truncate">{softPrice(event.cost, event.currency)}</span>
            {seats !== null && <span className="block text-xs font-medium text-amber-700 dark:text-amber-400">{seats === 0 ? 'ظرفیت تکمیل' : `فقط ${pNum(seats)} جای خالی`}</span>}
          </span>
          {over || cancelled ? (
            <span className="shrink-0 text-sm text-gray-500">{cancelled ? 'لغو شد' : 'برگزار شد'}</span>
          ) : (
            <button
              onClick={(e) => { e.stopPropagation(); attend(event); }}
              className={`shrink-0 inline-flex items-center gap-1.5 px-4 min-h-[40px] rounded-xl text-sm font-semibold ${going && !event.ticketUrl ? 'soft text-gray-800 dark:text-gray-200' : 'bg-brand-600 dark:bg-brand-700 text-white'}`}
            >
              {event.ticketUrl && <ExternalLink className="w-4 h-4" />}
              {event.ticketUrl ? 'سایت رسمی' : paid ? (going ? 'بلیت دارم' : 'می‌خوام برم') : going ? 'میام' : 'منم میام'}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
