/** First letters of a person's or organizer's name in a tinted circle. */
export function Avatar({ name, className = 'w-10 h-10' }: { name?: string | null; className?: string }) {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  // Persian letters join, so a zero-width non-joiner keeps two initials apart.
  const initials = parts.length > 1 ? `${parts[0][0]}‌${parts[parts.length - 1][0]}` : (parts[0]?.[0] || '؟');
  return (
    <span aria-hidden className={`rounded-full shrink-0 inline-flex items-center justify-center text-sm font-semibold leading-none bg-brand-100 text-brand-700 dark:bg-[#332B4D] dark:text-brand-200 ${className}`}>
      {initials}
    </span>
  );
}
