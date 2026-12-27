import { useId, useState } from 'react';
import { Check } from 'lucide-react';

type Option = { id: number; name: string };

/** Picks several items from a list by tapping them (no Ctrl key, works on phones). Long lists get a search box. */
export function MultiPick({ label, options, value, onChange, empty }: { label: string; options: Option[]; value: number[]; onChange: (ids: number[]) => void; empty: string }) {
  const [query, setQuery] = useState('');
  const id = useId();
  const long = options.length > 8;
  // The chosen ones stay in sight whatever the search says.
  const shown = options.filter(o => value.includes(o.id) || o.name.includes(query.trim())).slice(0, 40);
  const toggle = (o: number) => onChange(value.includes(o) ? value.filter(x => x !== o) : [...value, o]);
  return (
    <div role="group" aria-labelledby={id}>
      <span id={id} className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">{label}</span>
      {long && <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="جستجو در فهرست" aria-label={`جستجو در ${label}`} className="field w-full mb-2" />}
      {options.length === 0 ? <p className="text-sm text-gray-500">{empty}</p> : (
        <div className="flex flex-wrap gap-2 max-h-44 overflow-y-auto">
          {shown.map(o => {
            const on = value.includes(o.id);
            return (
              <button key={o.id} type="button" aria-pressed={on} onClick={() => toggle(o.id)}
                className={`inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-full text-sm border ${on ? 'bg-brand-600 dark:bg-brand-700 text-white border-transparent' : 'card text-gray-700 dark:text-gray-300'}`}>
                {on && <Check className="w-4 h-4" />} {o.name}
              </button>
            );
          })}
          {shown.length === 0 && <p className="text-sm text-gray-500">موردی پیدا نشد.</p>}
        </div>
      )}
    </div>
  );
}
