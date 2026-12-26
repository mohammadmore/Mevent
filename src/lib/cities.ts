import { useEffect, useState } from 'react';
import { api } from './apiClient';

/** Always offered, also before anything is published there. */
const BIG_CITIES = ['تهران', 'اصفهان', 'شیراز', 'مشهد', 'تبریز', 'کرج', 'رشت', 'یزد', 'کیش', 'قم', 'اهواز', 'کرمان'];
let known: string[] | null = null;

/** Cities to choose from: those that have something on (most first), then the big ones. */
export function useCities(...extra: (string | null | undefined)[]): string[] {
  const [cities, setCities] = useState(known || BIG_CITIES);
  useEffect(() => {
    if (known) return;
    api<{ data: { city: string }[] }>('/api/trip-cities', { silent: true })
      .then(d => { known = [...new Set([...d.data.map(c => c.city), ...BIG_CITIES])]; setCities(known); })
      .catch(() => {});
  }, []);
  return [...new Set([...extra.filter((c): c is string => Boolean(c)), ...cities])];
}
