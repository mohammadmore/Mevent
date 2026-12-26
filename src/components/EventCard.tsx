import type { ReactNode } from 'react';
import { Calendar, MapPin } from 'lucide-react';
import type { Event } from '../types';
import { eventTimeLabel } from '../lib/format';
import { getEventBackgroundIcon } from '../lib/icons';

const FADE = 'linear-gradient(to bottom, black 50%, transparent 100%)';

export const organizerAvatar = (event: Event) =>
  `https://api.dicebear.com/7.x/notionists/svg?seed=${event.organizerId || event.title}&backgroundColor=transparent`;

const STYLES = {
  plain: 'bg-white dark:bg-surface border-gray-300 dark:border-white/20',
  saved: 'bg-[#DCE4B8] dark:bg-blue-500/10 border-[#747E4D] dark:border-blue-500/50 dark:shadow-[0_0_15px_rgba(168,85,247,0.15)]',
  going: 'bg-[#FFEAD1] dark:bg-accent/10 border-[#FD6F2F] dark:border-accent/50 dark:shadow-[0_0_15px_rgba(217,255,0,0.15)]',
};

interface EventCardProps {
  event: Event;
  state?: keyof typeof STYLES;
  onOpen: () => void;
  /** Shown at the end of the title row. */
  aside?: ReactNode;
  distance?: string | null;
  showDescription?: boolean;
  children?: ReactNode;
}

export function EventCard({ event, state = 'plain', onOpen, aside, distance, showDescription, children }: EventCardProps) {
  return (
    <article
      className={`group break-inside-avoid rounded-2xl border-2 transition-all duration-300 relative overflow-hidden cursor-pointer ${STYLES[state]}`}
      onClick={onOpen}
    >
      {getEventBackgroundIcon(event.bgIcon, event.tags || [], state !== 'plain')}
      {event.imageUrl && (
        <div className="w-full h-64 overflow-hidden relative z-0">
          <img
            loading="lazy"
            src={event.imageUrl}
            alt=""
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            style={{ WebkitMaskImage: FADE, maskImage: FADE }}
          />
        </div>
      )}
      <div className="p-4 relative z-10">
        <div className="flex justify-between items-start mb-3">
          <div className="flex gap-3 min-w-0">
            <img src={organizerAvatar(event)} alt="" className="w-10 h-10 rounded-full border border-gray-200 dark:border-white/10 shrink-0 bg-gray-100 dark:bg-surface-2/50" />
            <div className="min-w-0">
              <h3 className="font-bold text-lg mb-1 text-olive dark:text-gray-100">
                {/* A real button, so the card also opens from the keyboard. */}
                <button
                  onClick={(e) => { e.stopPropagation(); onOpen(); }}
                  className="text-right transition-colors group-hover:text-teal-600 dark:group-hover:text-accent"
                >
                  {event.title}
                </button>
              </h3>
              {showDescription && event.description && (
                <p className="text-sm leading-relaxed text-gray-600 dark:text-gray-400 line-clamp-4">{event.description}</p>
              )}
            </div>
          </div>
          {aside}
        </div>
        <div className="flex flex-col gap-2 text-xs font-medium text-gray-600 dark:text-gray-400 mb-4">
          <div className="flex items-center gap-1.5">
            <Calendar className="w-4 h-4 shrink-0" />
            <span className="truncate">{eventTimeLabel(event)}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <MapPin className="w-4 h-4 shrink-0" />
            <span dir="auto" className="truncate text-right">{event.location?.address || 'مکان نامشخص'}</span>
          </div>
          {distance && <div className="ps-5 font-bold text-teal-600 dark:text-accent">{distance} فاصله</div>}
        </div>
        {children}
      </div>
    </article>
  );
}

export function EventTags({ tags }: { tags?: string[] }) {
  return tags?.map((tag) => (
    <span key={tag} className="text-xs bg-gray-100 dark:bg-surface-2 text-gray-700 dark:text-gray-300 px-2 py-1 rounded-md border border-gray-200 dark:border-white/10">
      {tag}
    </span>
  ));
}
