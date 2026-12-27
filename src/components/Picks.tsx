import React from 'react';
import { CalendarDays, Footprints, Sparkles, Store } from 'lucide-react';
import { navigate } from '../lib/router';
import { softPrice } from '../lib/format';
import { Cover } from './Cover';
import { VibeChips } from './VibeChips';

// One suggestion from the "I'm bored" picker or the no-cost section: an event, a place that is
// open, or a walk. The reason line ("آروم و دنج · تا ۲۳:۰۰ بازه") matters more than the price.

export type Pick = {
  kind: 'event' | 'place' | 'vibe';
  id: number;
  title: string;
  subtitle: string | null;
  imageUrl: string | null;
  url: string;
  reason: string;
  vibes: string[];
  cost: number | null;
  currency?: string | null;
  free: boolean;
  startTime: string | null;
  distanceKm: number | null;
};

const KIND = {
  event: { label: 'برنامه', Icon: CalendarDays },
  place: { label: 'پاتوق', Icon: Store },
  vibe: { label: 'قدم زدن', Icon: Footprints },
};

/** Query string for the visitor's location (or city) used by the suggestion endpoints. */
export function locationQuery(city: string | undefined, loc: { lat: number; lng: number } | null) {
  const p = new URLSearchParams();
  if (city && city !== 'all') p.set('city', city);
  if (loc) { p.set('lat', String(loc.lat)); p.set('lng', String(loc.lng)); }
  return p;
}

export function PickCard({ pick, size = 'large' }: { pick: Pick; size?: 'large' | 'compact' }) {
  const { label, Icon } = KIND[pick.kind];
  const large = size === 'large';
  return (
    <button
      onClick={() => navigate(pick.url)}
      data-pick={`${pick.kind}:${pick.id}`}
      className={`text-right card border rounded-2xl overflow-hidden flex hover:border-gray-300 dark:hover:border-white/20 transition-colors ${large ? 'w-full gap-4 p-3' : 'w-64 shrink-0 gap-3 p-2.5'}`}
    >
      <Cover src={pick.imageUrl} kind={pick.kind === 'event' ? 'event' : 'place'} tags={[pick.title, pick.subtitle || '']} className={`${large ? 'w-24 h-24' : 'w-16 h-16'} rounded-xl shrink-0`} iconClassName={large ? 'w-8 h-8' : 'w-6 h-6'} />
      <div className="min-w-0 flex-1 flex flex-col gap-1">
        <span className="text-xs text-gray-500 flex items-center gap-1">
          <Icon className="w-3.5 h-3.5" /> {label}{pick.subtitle ? ` · ${pick.subtitle}` : ''}
        </span>
        <span className={`font-bold text-gray-900 dark:text-gray-100 ${large ? 'text-base' : 'text-sm truncate'}`}>{pick.title}</span>
        {pick.reason && (
          <span className={`text-xs text-brand-700 dark:text-brand-300 flex items-start gap-1 ${large ? '' : 'line-clamp-2'}`}>
            <Sparkles className="w-3.5 h-3.5 shrink-0 mt-0.5" /> {pick.reason}
          </span>
        )}
        {large && <VibeChips vibes={pick.vibes} max={2} className="mt-1" />}
        {pick.kind === 'event' && pick.cost !== null && <span className="text-xs text-gray-500 mt-auto">{softPrice(pick.cost, pick.currency)}</span>}
      </div>
    </button>
  );
}
