const COLORS = ['bg-teal-700', 'bg-indigo-700', 'bg-rose-700', 'bg-amber-800', 'bg-emerald-700', 'bg-purple-700', 'bg-sky-700', 'bg-orange-800'];

/** The first letter of a name, on a colour that stays the same for each person. */
export function Avatar({ id, name, className = 'w-10 h-10' }: { id: number; name?: string | null; className?: string }) {
  return (
    <span aria-hidden className={`rounded-full shrink-0 flex items-center justify-center font-bold text-white ${COLORS[(id || 0) % COLORS.length]} ${className}`}>
      {name?.trim().charAt(0).toUpperCase() || 'م'}
    </span>
  );
}
