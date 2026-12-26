import { ReactNode, useState } from 'react';
import { Edit, Eye, EyeOff, Plus, Search, X } from 'lucide-react';
import { api, showToast } from '../../lib/apiClient';
import { StatusBadge } from '../StatusBadge';

interface Props {
  kind: 'places' | 'vibes' | 'flows' | 'chains';
  noun: string;
  items: any[];
  detail?: { title: string; of: (item: any) => string };
  form: (item: any | null, done: () => void) => ReactNode;
  onChanged: () => void;
}

/** One kind of content in the admin panel: search, state, edit, publish or hide. */
export function AdminContent({ kind, noun, items, detail, form, onChanged }: Props) {
  const [editing, setEditing] = useState<any | 'new' | null>(null);
  const [query, setQuery] = useState('');
  const name = (item: any) => item.name || item.title;
  const done = () => { setEditing(null); onChanged(); };

  if (editing) {
    return (
      <div className="glass border rounded-2xl p-6 w-full relative" dir="rtl">
        <button type="button" aria-label="بستن" onClick={() => setEditing(null)} className="absolute top-4 left-4 p-2 glass-soft text-gray-600 dark:text-gray-300 rounded-full"><X className="w-5 h-5" /></button>
        <h3 className="font-bold text-lg mb-4 text-[#4C1D95] dark:text-gray-100">{editing === 'new' ? `افزودن ${noun}` : `ویرایش ${noun}: ${name(editing)}`}</h3>
        {form(editing === 'new' ? null : editing, done)}
      </div>
    );
  }

  const setStatus = async (item: any, status: string) => {
    try {
      await api(`/api/admin/${kind}/${item.id}`, { method: 'PUT', body: kind === 'chains' ? { ...item, status } : { status } });
      showToast(status === 'PUBLISHED' ? 'منتشر شد.' : 'پنهان شد.', 'success');
    } catch { /* toast shown */ }
    onChanged();
  };
  const shown = items.filter(i => !query.trim() || String(name(i)).includes(query.trim()));
  const action = 'p-2.5 rounded-lg glass-soft hover:bg-gray-200 dark:hover:bg-white/10 text-gray-600 dark:text-gray-300';
  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
          <input type="search" aria-label={`جستجوی ${noun}`} placeholder={`جستجوی ${noun}`} value={query} onChange={e => setQuery(e.target.value)} className="w-full pr-10 pl-4 py-3 border rounded-xl text-sm glass" />
        </div>
        <button onClick={() => setEditing('new')} className="px-4 rounded-xl bg-teal-600 dark:bg-[#7C3AED] text-white text-sm font-bold flex items-center gap-1 shrink-0"><Plus className="w-4 h-4" /> افزودن</button>
      </div>
      <div className="glass border border-gray-300 dark:border-white/20 rounded-xl overflow-x-auto shadow-sm">
        <table className="w-full text-sm text-right">
          <thead className="glass-soft text-gray-700 dark:text-gray-300 font-medium">
            <tr><th className="px-4 py-3">نام</th>{detail && <th className="px-4 py-3">{detail.title}</th>}<th className="px-4 py-3">وضعیت</th><th className="px-4 py-3">عملیات</th></tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-white/10">
            {shown.map(item => (
              <tr key={item.id}>
                <td className="px-4 py-3 font-bold text-gray-900 dark:text-gray-100">{name(item)}<span className="block text-xs font-normal text-gray-500">{item.city}</span></td>
                {detail && <td className="px-4 py-3">{detail.of(item)}</td>}
                <td className="px-4 py-3"><StatusBadge status={item.status} /></td>
                <td className="px-4 py-3">
                  <div className="flex gap-1">
                    <button onClick={() => setEditing(item)} aria-label={`ویرایش ${name(item)}`} title="ویرایش" className={action}><Edit className="w-4 h-4" /></button>
                    {item.status === 'PUBLISHED'
                      ? <button onClick={() => setStatus(item, 'HIDDEN')} aria-label={`پنهان کردن ${name(item)}`} title="پنهان کن" className={action}><EyeOff className="w-4 h-4" /></button>
                      : <button onClick={() => setStatus(item, 'PUBLISHED')} aria-label={`انتشار ${name(item)}`} title="منتشر کن" className={`${action} text-emerald-600 dark:text-emerald-400`}><Eye className="w-4 h-4" /></button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p className="p-6 text-center text-gray-500">موردی پیدا نشد.</p>}
      </div>
    </div>
  );
}
