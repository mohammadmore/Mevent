import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Edit, ExternalLink, Eye, EyeOff, Search, Trash2, X } from 'lucide-react';
import { api, showToast } from '../../lib/apiClient';
import { confirmDialog } from '../../lib/dialog';
import { eventTimeLabel, pNum } from '../../lib/format';
import { navigate } from '../../lib/router';
import { EventChangeActions } from '../EventChangeActions';
import EventForm from '../EventForm';
import { StatusBadge } from '../StatusBadge';

type Page = { data: any[]; total: number; page: number; pageSize: number };
const FILTERS = [['', 'همه وضعیت‌ها'], ['PUBLISHED', 'منتشر شده'], ['DRAFT', 'پیش‌نویس'], ['HIDDEN', 'پنهان شده'], ['CANCELLED', 'لغو شده']] as const;

/** Every event of the site: found by name, city, organizer or id, 50 per page. */
export function AdminEvents({ onChanged }: { onChanged: () => void }) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [crawled, setCrawled] = useState(false);
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<Page | null>(null);
  const [editing, setEditing] = useState<any>(null);

  useEffect(() => {
    const ac = new AbortController();
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ page: String(page), q: query.trim(), status, ...(crawled ? { source: 'CRAWLER' } : {}) });
      api<Page>(`/api/admin/events?${params}`, { signal: ac.signal }).then(setResult).catch(() => {});
    }, query ? 300 : 0);
    return () => { ac.abort(); clearTimeout(timer); };
  }, [query, status, crawled, page, version]);

  const changed = () => { setVersion(v => v + 1); onChanged(); };
  const setEventStatus = async (e: any, next: 'PUBLISHED' | 'DRAFT') => {
    if (next === 'DRAFT' && !(await confirmDialog({ title: `برداشتن «${e.title}» از سایت`, message: 'رویداد پیش‌نویس می‌شود و دیگر برای کاربران دیده نمی‌شود.', confirmText: 'پیش‌نویس کن', danger: true }))) return;
    try {
      await api(`/api/events/${e.id}`, { method: 'PUT', body: { status: next } });
      showToast(next === 'PUBLISHED' ? 'منتشر شد.' : 'پیش‌نویس شد.', 'success');
    } catch { /* toast shown */ }
    changed();
  };
  const remove = async (e: any) => {
    if (!(await confirmDialog({ title: `حذف «${e.title}»`, message: 'رویداد و ثبت‌نام‌های رایگانش برای همیشه حذف می‌شود. رویدادی که بلیت فروخته حذف نمی‌شود؛ آن را لغو کنید.', confirmText: 'حذف', danger: true }))) return;
    try {
      await api(`/api/events/${e.id}`, { method: 'DELETE' });
      showToast('رویداد حذف شد.', 'success');
    } catch { /* toast shown */ }
    changed();
  };

  if (editing) {
    return (
      <div className="glass rounded-2xl p-6 shadow-sm border w-full relative" dir="rtl">
        <button type="button" aria-label="بستن" onClick={() => setEditing(null)} className="absolute top-4 left-4 p-2 glass-soft text-gray-600 dark:text-gray-300 rounded-full"><X className="w-5 h-5" /></button>
        <h3 className="font-bold text-lg mb-4 text-[#4C1D95] dark:text-gray-100">ویرایش رویداد: {editing.title}</h3>
        <div className="mb-6"><EventChangeActions event={editing} onChanged={() => { setEditing(null); changed(); }} /></div>
        <EventForm isAdmin initialData={editing} onSuccess={() => { setEditing(null); changed(); }} />
      </div>
    );
  }

  const pages = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1;
  const action = 'p-2.5 rounded-lg glass-soft hover:bg-gray-200 dark:hover:bg-white/10 disabled:opacity-40 text-gray-600 dark:text-gray-300';
  const field = 'py-3 px-3 border rounded-xl text-sm glass';
  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex flex-wrap gap-2 items-center">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
          <input type="search" aria-label="جستجوی رویداد" placeholder="نام، شهر، برگزارکننده یا شناسه" value={query}
            onChange={e => { setQuery(e.target.value); setPage(1); }} className={`${field} w-full pr-10`} />
        </div>
        <select aria-label="وضعیت" value={status} onChange={e => { setStatus(e.target.value); setPage(1); }} className={field}>
          {FILTERS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm min-h-[44px]"><input type="checkbox" className="w-4 h-4" checked={crawled} onChange={e => { setCrawled(e.target.checked); setPage(1); }} /> فقط خزش‌شده‌ها</label>
      </div>
      <div className="glass border border-gray-300 dark:border-white/20 rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-right">
            <thead className="glass-soft text-gray-700 dark:text-gray-300 font-medium border-b border-gray-300 dark:border-white/20">
              <tr>{['شناسه', 'عنوان', 'زمان', 'برگزارکننده', 'بلیت', 'وضعیت', 'عملیات'].map(h => <th key={h} className="px-4 py-3 whitespace-nowrap">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-white/10">
              {result?.data.map(e => (
                <tr key={e.id}>
                  <td className="px-4 py-3 text-gray-500">{pNum(e.id)}</td>
                  <td className="px-4 py-3 font-bold text-gray-900 dark:text-gray-100 min-w-[160px]">{e.title}<span className="block text-xs font-normal text-gray-500">{e.city}</span></td>
                  <td className="px-4 py-3 text-xs text-gray-600 dark:text-gray-400 min-w-[130px]">{eventTimeLabel(e)}</td>
                  <td className="px-4 py-3 text-gray-700 dark:text-gray-300">{e.organizerName || '-'}</td>
                  <td className="px-4 py-3">{pNum(e.ticketCount)}</td>
                  <td className="px-4 py-3"><StatusBadge status={e.status} /></td>
                  <td className="px-4 py-3">
                    <div className="flex gap-1">
                      <button onClick={() => navigate(`/events/${e.id}`)} aria-label={`دیدن ${e.title}`} title="دیدن" className={action}><ExternalLink className="w-4 h-4" /></button>
                      <button onClick={() => setEditing(e)} aria-label={`ویرایش ${e.title}`} title="ویرایش" className={action}><Edit className="w-4 h-4" /></button>
                      {e.status !== 'CANCELLED' && (e.status === 'PUBLISHED'
                        ? <button onClick={() => setEventStatus(e, 'DRAFT')} aria-label={`پیش‌نویس کردن ${e.title}`} title="پیش‌نویس کن" className={action}><EyeOff className="w-4 h-4" /></button>
                        : <button onClick={() => setEventStatus(e, 'PUBLISHED')} aria-label={`انتشار ${e.title}`} title="منتشر کن" className={`${action} text-emerald-600 dark:text-emerald-400`}><Eye className="w-4 h-4" /></button>)}
                      <button onClick={() => remove(e)} aria-label={`حذف ${e.title}`} title="حذف" className={`${action} text-red-600 dark:text-red-400`}><Trash2 className="w-4 h-4" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {result?.data.length === 0 && <p className="p-6 text-center text-gray-500">رویدادی پیدا نشد.</p>}
        {pages > 1 && (
          <div className="flex items-center justify-center gap-4 p-3 text-sm text-gray-700 dark:text-gray-300">
            <button aria-label="صفحه قبل" className={action} disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronRight className="w-4 h-4" /></button>
            صفحه {pNum(page)} از {pNum(pages)}
            <button aria-label="صفحه بعد" className={action} disabled={page >= pages} onClick={() => setPage(page + 1)}><ChevronLeft className="w-4 h-4" /></button>
          </div>
        )}
      </div>
    </div>
  );
}
