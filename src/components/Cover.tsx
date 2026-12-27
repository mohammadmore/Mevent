import { useEffect, useState } from 'react';
import { Store, Users } from 'lucide-react';
import { eventIcon } from '../lib/icons';

type Props = {
  src?: string | null;
  alt?: string;
  /** What to draw when there is no photo, or it fails to load. */
  kind?: 'event' | 'place' | 'hub';
  tags?: string[];
  bgIcon?: string | null;
  /** Size and shape of the frame, e.g. "aspect-video w-full". */
  className?: string;
  iconClassName?: string;
};

/**
 * The picture of an event, place or group. Without a photo (or when it cannot be loaded) a plain
 * tinted panel with the category's icon takes its place, so cards never show a broken image.
 */
export function Cover({ src, alt = '', kind = 'event', tags, bgIcon, className = '', iconClassName = 'w-10 h-10' }: Props) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const Icon = kind === 'place' ? Store : kind === 'hub' ? Users : eventIcon(bgIcon, tags);
  return (
    <span className={`relative block overflow-hidden bg-brand-50 dark:bg-surface-2 ${className}`}>
      {src && !failed
        ? <img src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} className="absolute inset-0 w-full h-full object-cover" />
        : <span className="absolute inset-0 flex items-center justify-center text-brand-400 dark:text-brand-300/60"><Icon aria-hidden strokeWidth={1.5} className={iconClassName} /></span>}
    </span>
  );
}
