/** First letters of a person's or organizer's name in a circle with the pale brand gradient. */
export function Avatar({ name, className = 'w-10 h-10' }: { name?: string | null; className?: string }) {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  // Persian letters join, so a zero-width non-joiner keeps two initials apart.
  const initials = parts.length > 1 ? `${parts[0][0]}‌${parts[parts.length - 1][0]}` : (parts[0]?.[0] || '؟');
  return (
    <span aria-hidden className={`rounded-full shrink-0 inline-flex items-center justify-center text-sm font-semibold leading-none brand-tint bg-white dark:bg-surface-2 text-brand-700 dark:text-brand-200 ${className}`}>
      {initials}
    </span>
  );
}
