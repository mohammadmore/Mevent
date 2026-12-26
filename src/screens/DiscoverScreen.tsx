import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Bookmark, CheckCircle, CreditCard, ExternalLink, Filter, MapPin, Plane, RefreshCw, Search, Sparkles, Store } from 'lucide-react';
import type { Chain, Event, Flow, Place, Vibe } from '../types';
import DiscoveryHeader from '../components/DiscoveryHeader';
import { EventCard, EventTags } from '../components/EventCard';
import { PriceWidget } from '../components/PriceWidget';
import { fetchList } from '../lib/apiClient';
import { distanceLabel } from '../lib/format';
import { placeTypeLabel } from '../lib/placeTypes';
import { matchesFilters, matchesText, type DateFilter, type PriceFilter } from '../lib/filters';

interface DiscoverScreenProps {
  events: Event[];
  loading: boolean;
  failed: boolean;
  searchQuery: string;
  saved: Event[];
  going: Event[];
  userLocation: { lat: number; lng: number } | null;
  onRefresh: () => void;
  onOpenEvent: (event: Event) => void;
  onOpenPlace: (place: Place) => void;
  onOpenFlow: (flow: Flow) => void;
  onOpenVibe: (vibe: Vibe) => void;
  onOpenChain: (chain: Chain) => void;
  onOpenMap: () => void;
  onPlanTrip: () => void;
  onToggle: (event: Event, type: 'SAVE' | 'RSVP') => void;
  onBuy: (event: Event) => void;
}

const CHIP = 'px-3 py-1.5 rounded-lg text-xs font-medium';
const PRICES: [PriceFilter, string][] = [['all', 'همه'], ['free', 'رایگان'], ['paid', 'پولی']];
const DATES: [DateFilter, string][] = [['all', 'همه زمان‌ها'], ['today', 'امروز'], ['weekend', 'آخر هفته']];

function Options<T extends string>({ label, options, value, onChange }: { label: string; options: [T, string][]; value: T; onChange: (value: T) => void }) {
  return (
    <div role="group" aria-label={label}>
      <span className="text-xs font-bold text-gray-700 dark:text-gray-300 mb-2 block">{label}</span>
      <div className="flex gap-2">
        {options.map(([id, text]) => (
          <button
            key={id}
            aria-pressed={value === id}
            onClick={() => onChange(id)}
            className={`${CHIP} ${value === id ? 'bg-teal-600 dark:bg-accent text-white dark:text-black' : 'bg-white dark:bg-surface border border-gray-200 dark:border-white/10 text-gray-700 dark:text-gray-300'}`}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

export function DiscoverScreen(props: DiscoverScreenProps) {
  const { events, loading, failed, searchQuery, saved, going, userLocation, onOpenEvent, onToggle, onBuy } = props;
  const [category, setCategory] = useState('all');
  const [searchType, setSearchType] = useState<'all' | 'events' | 'places'>('all');
  const [showFilters, setShowFilters] = useState(false);
  const [price, setPrice] = useState<PriceFilter>('all');
  const [date, setDate] = useState<DateFilter>('all');
  const [places, setPlaces] = useState<Place[]>([]);

  const searching = searchQuery.trim() !== '';
  useEffect(() => {
    if (searching && places.length === 0) fetchList<Place>('/api/places').then(setPlaces).catch(console.error);
  }, [searching, places.length]);

  // The list on this screen holds only some of the events, so the server searches them all.
  const query = searchQuery.trim();
  const [found, setFound] = useState<{ query: string; events: Event[]; failed?: boolean } | null>(null);
  useEffect(() => {
    if (!query) return setFound(null);
    let stale = false;
    const timer = setTimeout(() => {
      fetchList<Event>(`/api/events/search?q=${encodeURIComponent(query)}`)
        .then((list) => !stale && setFound({ query, events: list }))
        .catch(() => !stale && setFound({ query, events: [], failed: true }));
    }, 300);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query]);
  const busy = searching ? found?.query !== query : loading;
  const problem = searching ? !busy && !!found?.failed : failed;

  const categories = useMemo(() => [...new Set(events.flatMap((e) => e.tags || []))].filter(Boolean), [events]);
  // The chips are hidden while searching, so they must not filter the results either.
  // A chosen category can also disappear when the events are reloaded.
  const activeCategory = searching || !categories.includes(category) ? 'all' : category;
  const visible = (searching ? found?.events ?? [] : events).filter((e) =>
    (activeCategory === 'all' || e.tags?.includes(activeCategory)) &&
    (!searching || matchesFilters(e, price, date)));

  const showEvents = !searching || searchType !== 'places';
  const foundPlaces = searching && searchType !== 'events'
    ? places.filter((p) => matchesText(searchQuery, p.name, placeTypeLabel(p.type), p.description, p.address))
    : [];
  const nothingFound = !busy && !problem && (!showEvents || visible.length === 0) && foundPlaces.length === 0;

  return (
    <div className="space-y-6">
      <DiscoveryHeader onFlowSelect={props.onOpenFlow} onVibeSelect={props.onOpenVibe} onChainSelect={props.onOpenChain} />

      <div className="bg-gradient-to-r from-teal-800 via-teal-700 to-teal-900 dark:from-accent/15 dark:via-teal-700/10 dark:to-teal-500/15 border border-teal-600/30 dark:border-accent/30 rounded-2xl p-4 text-white dark:text-gray-100 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-white/20 dark:bg-accent/20 flex items-center justify-center text-white dark:text-accent shrink-0">
            <Plane className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-base">برنامه‌ریزی سفر</h3>
            <p className="text-xs text-white/90 dark:text-gray-300 mt-0.5">شهر، تاریخ و علایقت رو بگو؛ پکیج رویدادها و پاتوق‌ها رو یکجا تحویل بگیر!</p>
          </div>
        </div>
        <button onClick={props.onPlanTrip} className="w-full sm:w-auto bg-white text-teal-900 hover:bg-teal-50 dark:hover:bg-accent dark:text-black dark:hover:bg-lime-400 font-bold text-xs px-4 py-2.5 rounded-xl transition-all shrink-0 flex items-center justify-center gap-2 shadow-sm">
          <Sparkles className="w-4 h-4" />
          چیدن پکیج سفر
        </button>
      </div>

      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-olive dark:text-gray-100 flex items-center gap-2">
            {searching ? 'نتایج جستجو' : 'پیشنهادهای ویژه شما'}
            <button aria-label="بروزرسانی رویدادها" onClick={props.onRefresh} disabled={loading} className="p-1.5 rounded-full hover:bg-teal-50 dark:hover:bg-white/5 text-gray-600 dark:text-gray-400">
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-teal-600 dark:text-accent' : ''}`} />
            </button>
          </h2>
          <button onClick={props.onOpenMap} className="flex items-center gap-2 text-sm font-medium text-teal-600 dark:text-accent bg-teal-600/10 dark:bg-accent/10 px-3 py-1.5 rounded-full hover:bg-teal-600/20 dark:hover:bg-accent/20 transition-colors">
            <MapPin className="w-4 h-4" /> روی نقشه
          </button>
        </div>

        {searching ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              {([['all', 'همه نتایج'], ['events', 'رویدادها'], ['places', 'پاتوق‌ها']] as const).map(([id, label]) => (
                <button key={id} aria-pressed={searchType === id} onClick={() => setSearchType(id)} className={`${CHIP} ${searchType === id ? 'bg-teal-600 dark:bg-accent text-white dark:text-black' : 'bg-gray-200 dark:bg-white/10 text-gray-700 dark:text-gray-300'}`}>
                  {label}
                </button>
              ))}
              <button aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)} className={`${CHIP} flex items-center gap-1.5 border border-gray-200 dark:border-white/10 text-gray-700 dark:text-gray-300`}>
                <Filter className="w-3.5 h-3.5" /> فیلترهای بیشتر
              </button>
            </div>
            {showFilters && (
              <div className="bg-gray-100 dark:bg-surface-2 border border-gray-200 dark:border-white/10 p-4 rounded-xl space-y-4">
                <Options label="هزینه" options={PRICES} value={price} onChange={setPrice} />
                <Options label="زمان" options={DATES} value={date} onChange={setDate} />
              </div>
            )}
          </>
        ) : (
          <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-hide -mx-6 px-6 md:mx-0 md:px-0">
            {['all', ...categories].map((cat) => (
              <button key={cat} aria-pressed={activeCategory === cat} onClick={() => setCategory(cat)} className="relative whitespace-nowrap px-4 py-1.5 rounded-full text-sm font-medium group">
                {activeCategory === cat && (
                  <motion.span layoutId="active-category" className="absolute inset-0 bg-teal-600 dark:bg-accent rounded-full shadow-sm" transition={{ type: 'spring', stiffness: 500, damping: 35 }} />
                )}
                <span className={`relative ${activeCategory === cat ? 'text-white dark:text-black font-bold' : 'text-gray-700 dark:text-gray-300 group-hover:text-gray-900 dark:group-hover:text-white'}`}>
                  {cat === 'all' ? 'همه' : cat}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {problem && !busy && (
        <div className="py-12 flex flex-col items-center gap-4 text-center">
          <p className="text-gray-600 dark:text-gray-400">دریافت رویدادها ناموفق بود.</p>
          <button onClick={props.onRefresh} className="px-5 py-2 bg-teal-600 dark:bg-accent text-white dark:text-black hover:bg-teal-700 dark:hover:bg-accent-hover rounded-xl font-bold text-sm">تلاش دوباره</button>
        </div>
      )}

      {nothingFound && (
        <div className="py-16 flex flex-col items-center justify-center text-center">
          <Search className="w-12 h-12 text-gray-500 dark:text-gray-400 mb-4" />
          <h3 className="text-lg font-bold text-olive dark:text-gray-100 mb-1">{searching ? 'نتیجه‌ای یافت نشد' : 'رویدادی یافت نشد'}</h3>
          <p className="text-gray-600 dark:text-gray-400">{searching ? 'با این جستجو و فیلترها چیزی پیدا نکردیم.' : 'هنوز رویدادی برای نمایش وجود ندارد.'}</p>
        </div>
      )}

      {foundPlaces.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {foundPlaces.map((place) => (
            <button key={place.id} onClick={() => props.onOpenPlace(place)} className="flex items-center gap-3 p-4 text-right rounded-2xl border border-gray-200 dark:border-white/10 bg-white dark:bg-surface hover:border-teal-600/50 dark:hover:border-accent/50 transition-colors">
              <Store className="w-6 h-6 shrink-0 text-teal-600 dark:text-accent" />
              <span className="min-w-0">
                <span className="block font-bold text-gray-900 dark:text-gray-100">{place.name}</span>
                <span className="block text-xs text-gray-600 dark:text-gray-400 truncate">{[placeTypeLabel(place.type), place.address].filter(Boolean).join(' • ')}</span>
              </span>
            </button>
          ))}
        </div>
      )}

      {showEvents && (
        <div className="columns-1 sm:columns-2 lg:columns-3 gap-4 md:gap-6 space-y-4 md:space-y-6">
          {busy && visible.length === 0 && Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="break-inside-avoid rounded-2xl border border-gray-200 dark:border-white/10 bg-white/90 dark:bg-surface overflow-hidden animate-pulse">
              <div className="w-full h-40 bg-teal-100 dark:bg-white/10" />
              <div className="p-4 space-y-3">
                <div className="h-5 bg-teal-100 dark:bg-white/10 rounded w-3/4" />
                <div className="h-4 bg-teal-100 dark:bg-white/10 rounded w-1/2" />
              </div>
            </div>
          ))}
          <AnimatePresence mode="popLayout">
            {visible.map((event) => {
              const isGoing = going.some((e) => e.id === event.id);
              const isSaved = saved.some((e) => e.id === event.id);
              return (
                <motion.div key={event.id} layout initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} transition={{ duration: 0.2 }} className="break-inside-avoid">
                  <EventCard
                    event={event}
                    state={isGoing ? 'going' : isSaved ? 'saved' : 'plain'}
                    onOpen={() => onOpenEvent(event)}
                    showDescription
                    distance={userLocation && distanceLabel(userLocation.lat, userLocation.lng, event.location?.lat, event.location?.lng)}
                    aside={<PriceWidget cost={event.cost} currency={event.currency} className="px-2.5 py-1 rounded-xl ms-2 shrink-0 bg-teal-600/10 dark:bg-accent/10 text-teal-600 dark:text-accent" />}
                  >
                    <div className="flex gap-2 mb-4 flex-wrap"><EventTags tags={event.tags} /></div>
                    <div className="pt-4 border-t border-gray-100 dark:border-white/5 flex justify-end gap-3" onClick={(e) => e.stopPropagation()}>
                      <button
                        aria-pressed={isSaved}
                        onClick={() => onToggle(event, 'SAVE')}
                        className={`flex items-center gap-2 border px-4 py-2 rounded-xl text-sm font-medium transition-colors shadow-sm ${isSaved ? 'bg-[#747E4D] text-white border-[#747E4D] dark:bg-surface dark:text-gray-300 dark:border-white/10' : 'bg-white dark:bg-surface text-[#747E4D] dark:text-gray-300 border-gray-200 dark:border-white/10 hover:bg-gray-50 dark:hover:bg-surface-2'}`}
                      >
                        <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-white dark:fill-blue-500 dark:text-blue-500' : ''}`} /> {isSaved ? 'ذخیره شده' : 'ذخیره'}
                      </button>
                      {event.cost > 0 ? (
                        <button onClick={() => onBuy(event)} className="flex items-center gap-2 bg-teal-600 dark:bg-accent text-white dark:text-black hover:bg-teal-700 dark:hover:bg-accent-hover px-4 py-2 rounded-xl text-sm font-medium transition-colors shadow-sm">
                          {event.ticketUrl ? <ExternalLink className="w-4 h-4" /> : <CreditCard className="w-4 h-4" />}
                          {event.ticketUrl ? 'سایت رسمی' : 'خرید بلیت'}
                        </button>
                      ) : (
                        <button
                          aria-pressed={isGoing}
                          onClick={() => onToggle(event, 'RSVP')}
                          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-colors shadow-sm ${isGoing ? 'bg-teal-600/20 dark:bg-accent/20 text-teal-600 dark:text-accent' : 'bg-teal-600 dark:bg-accent text-white dark:text-black hover:bg-teal-700 dark:hover:bg-accent-hover'}`}
                        >
                          <CheckCircle className="w-4 h-4" /> {isGoing ? 'می‌روم' : 'منم میام'}
                        </button>
                      )}
                    </div>
                  </EventCard>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
