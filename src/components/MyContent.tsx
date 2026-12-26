import { useEffect, useState } from 'react';
import { Edit, ExternalLink, X } from 'lucide-react';
import { api } from '../lib/apiClient';
import { navigate } from '../lib/router';
import { StatusBadge } from './StatusBadge';
import ChainForm from './ChainForm';
import FlowForm from './FlowForm';
import PlaceForm from './PlaceForm';
import VibeForm from './VibeForm';

const KINDS = [
  { key: 'places', noun: 'پاتوق', Form: PlaceForm },
  { key: 'chains', noun: 'زنجیره', Form: ChainForm },
  { key: 'vibes', noun: 'حال و هوا', Form: VibeForm },
  { key: 'flows', noun: 'جریان', Form: FlowForm },
] as const;

/** The places, chains, vibes and flows this organizer added, with their review state. */
export function MyContent({ version }: { version: number }) {
  const [data, setData] = useState<Record<string, any[]> | null>(null);
  const [editing, setEditing] = useState<{ kind: typeof KINDS[number]; item: any } | null>(null);
  const load = () => api<{ data: Record<string, any[]> }>('/api/organizer/content', { silent: true }).then(d => setData(d.data)).catch(() => {});
  useEffect(() => { load(); }, [version]);

  const rows = KINDS.flatMap(kind => (data?.[kind.key] || []).map(item => ({ kind, item })));
  if (!rows.length) return null;
  if (editing) {
    const { kind: { noun, Form }, item } = editing;
    return (
      <section className="glass rounded-2xl p-6 border relative">
        <button type="button" aria-label="بستن" onClick={() => setEditing(null)} className="absolute top-4 left-4 p-2 glass-soft rounded-full"><X className="w-5 h-5" /></button>
        <h3 className="font-bold text-lg mb-2 text-[#4C1D95] dark:text-gray-100">ویرایش {noun}: {item.name || item.title}</h3>
        <p className="text-xs text-gray-500 mb-4">پس از ذخیره، مدیر دوباره آن را بررسی می‌کند و تا آن زمان برای دیگران دیده نمی‌شود.</p>
        <Form initialData={item} onSuccess={() => { setEditing(null); load(); }} />
      </section>
    );
  }
  return (
    <section className="glass rounded-2xl border p-5">
      <h3 className="font-bold text-gray-900 dark:text-gray-100 mb-2">پاتوق‌ها و محتوای من</h3>
      <ul className="divide-y divide-gray-100 dark:divide-white/5">
        {rows.map(({ kind, item }) => {
          const name = item.name || item.title;
          return (
            <li key={`${kind.key}-${item.id}`} className="py-3 flex items-center justify-between gap-3">
              <span className="min-w-0"><span className="block font-bold text-sm text-gray-900 dark:text-gray-100 truncate">{name}</span><span className="text-xs text-gray-500">{kind.noun}{item.city ? ` · ${item.city}` : ''}</span></span>
              <span className="flex items-center gap-1 shrink-0">
                <StatusBadge status={item.status} />
                {item.status === 'PUBLISHED' && <button onClick={() => navigate(`/${kind.key}/${item.id}`)} aria-label={`دیدن ${name}`} className="p-2.5 rounded-lg glass-soft"><ExternalLink className="w-4 h-4" /></button>}
                {item.status !== 'HIDDEN' && <button onClick={() => setEditing({ kind, item })} aria-label={`ویرایش ${name}`} className="p-2.5 rounded-lg glass-soft"><Edit className="w-4 h-4" /></button>}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
