import React, { useEffect, useState } from 'react';
import ScrollRow from './ScrollRow';
import { ChevronLeft, Wallet } from 'lucide-react';
import { Event } from '../types';
import { api, showToast } from '../lib/apiClient';
import { navigate } from '../lib/router';
import { useAppData } from '../lib/appData';
import { MOODS } from '../lib/moods';
import { tehranParts } from '../lib/time';
import { MoodIcon } from './MoodIcon';
import { EventCard } from './EventCard';
import { PickCard, locationQuery } from './Picks';
import { useFreeData } from '../screens/FreeScreen';

// The top of the home screen: a greeting that asks how you feel, picks made for you, and things
// that cost nothing. Filters and the full list come after.

type Loc = { lat: number; lng: number } | null;

function greeting() {
  const h = tehranParts(new Date()).hour;
  if (h >= 5 && h < 11) return 'صبح بخیر';
  if (h >= 11 && h < 16) return 'روز بخیر';
  if (h >= 16 && h < 20) return 'عصر بخیر';
  return 'شب بخیر';
}

export function HomeGreeting() {
  const { profile } = useAppData();
  const name = profile?.name?.trim().split(/\s+/)[0];
  return (
    <div>
      <p className="text-sm text-gray-500">{greeting()}{name ? `، ${name}` : ''}</p>
      <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mt-0.5">امروز دلت چی می‌خواد؟</h1>
    </div>
  );
}

export function HomeShortcuts() {
  return (
    <div className="space-y-3">
      <ScrollRow className="flex gap-2 overflow-x-auto scrollbar-hide -mx-4 px-4 -my-2 py-2 md:-mx-1 md:px-1">
        {Object.entries(MOODS).map(([key, m]) => (
          <button key={key} onClick={() => navigate(`/bored?mood=${key}`)}
            className="shrink-0 inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-full card border text-sm text-gray-800 dark:text-gray-200 hover:border-gray-300 dark:hover:border-white/20">
            <MoodIcon name={key} className="w-4 h-4 text-brand-600 dark:text-brand-300" /> {m.label}
          </button>
        ))}
      </ScrollRow>
      <div className="flex gap-2">
        <button onClick={() => navigate('/bored')} className="flex-1 sm:flex-none px-5 min-h-[44px] rounded-xl bg-brand-600 dark:bg-brand-700 text-white text-sm font-semibold">
          حوصله‌م سر رفته، پیشنهاد بده
        </button>
        <button onClick={() => navigate('/free')} className="px-4 min-h-[44px] rounded-xl card border text-sm font-semibold text-gray-800 dark:text-gray-200 inline-flex items-center justify-center gap-1.5">
          <Wallet className="w-4 h-4" /> بدون خرج
        </button>
      </div>
    </div>
  );
}

function RowHeader({ title, subtitle, more }: { title: string; subtitle?: string; more?: () => void }) {
  return (
    <div className="flex items-end justify-between mb-3">
      <div>
        <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">{title}</h2>
        {subtitle && <p className="text-sm text-gray-500 mt-0.5">{subtitle}</p>}
      </div>
      {more && <button onClick={more} className="text-xs font-bold text-brand-600 dark:text-brand-300 flex items-center px-2 py-2.5 -my-2">همه <ChevronLeft className="w-4 h-4" /></button>}
    </div>
  );
}

export function ForYouRow({ city, userLocation }: { city?: string; userLocation: Loc }) {
  const { profile, profileLoaded } = useAppData();
  const [data, setData] = useState<{ personalized: boolean; data: Event[] } | null>(null);
  useEffect(() => {
    if (!profileLoaded) return; // wait until we know who is asking: one request, not two
    const ctrl = new AbortController();
    const p = locationQuery(userLocation ? undefined : city, userLocation);
    p.set('limit', '12');
    api<{ personalized: boolean; data: Event[] }>(`/api/for-you?${p}`, { silent: true, signal: ctrl.signal }).then(setData).catch(() => {});
    return () => ctrl.abort();
  }, [city, userLocation?.lat, userLocation?.lng, profile?.id, profileLoaded]);

  const dismiss = (event: Event) => {
    setData(d => d && { ...d, data: d.data.filter(e => e.id !== event.id) });
    if (!profile) return;
    api('/api/interactions', { body: { eventId: event.id, type: 'NOT_INTERESTED' }, silent: true })
      .then(() => showToast('باشه، از این دست کمتر نشونت می‌دیم.', 'info')).catch(() => {});
  };

  if (!data || data.data.length === 0) return null;
  return (
    <section aria-label="برای تو">
      <RowHeader title="برای تو"
        subtitle={data.personalized ? 'از روی چیزهایی که دیدی و دوست داشتی' : 'هرچی بیشتر بگردی و ذخیره کنی، بهتر می‌شناسیمت'} />
      <ScrollRow className="flex gap-4 overflow-x-auto scrollbar-hide -mx-4 px-4 md:-mx-1 md:px-1 -my-2 pt-2 pb-6 snap-x scroll-px-4">
        {data.data.map(e => (
          <div key={e.id} className="w-[272px] shrink-0 snap-start"><EventCard event={e} userLocation={userLocation} onDismiss={dismiss} /></div>
        ))}
      </ScrollRow>
    </section>
  );
}

export function FreeRow({ city, userLocation }: { city?: string; userLocation: Loc }) {
  const data = useFreeData(city, userLocation);
  if (!data) return null;
  const mix = [...data.today.slice(0, 4), ...data.openNow.slice(0, 3), ...data.walks.slice(0, 3)];
  if (mix.length === 0) return null;
  return (
    <section aria-label="بدون خرج">
      <RowHeader title="بدون خرج" subtitle="مجانی، همین امروز" more={() => navigate('/free')} />
      <ScrollRow className="flex gap-3 overflow-x-auto scrollbar-hide -mx-4 px-4 md:-mx-1 md:px-1 -my-2 pt-2 pb-6">
        {mix.map(p => <PickCard key={`${p.kind}:${p.id}`} pick={p} size="compact" />)}
      </ScrollRow>
    </section>
  );
}
