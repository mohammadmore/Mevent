import { useEffect, useState } from 'react';
import { fetchList, showToast } from '../../lib/apiClient';
import { formatEventDate } from '../../lib/format';
import { CARD, CELL, HEAD } from './ui';

interface Entry {
  id: number;
  actorName: string | null;
  action: string;
  target: string | null;
  details: unknown;
  createdAt: string;
}

const ACTIONS: Record<string, string> = {
  'user.role': 'تغییر نقش کاربر',
  'user.block': 'مسدود کردن کاربر',
  'user.unblock': 'رفع مسدودی کاربر',
  'user.recovery-code': 'ساخت کد بازیابی',
  'settings.update': 'تغییر تنظیمات',
  'event.delete': 'حذف رویداد',
  'hub.delete': 'حذف جامعه',
  'chain.delete': 'حذف زنجیره',
  'place.delete': 'حذف پاتوق',
  'vibes.delete': 'حذف حال و هوا',
  'flows.delete': 'حذف جریان',
};

export function AuditLog() {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  useEffect(() => {
    fetchList<Entry>('/api/admin/audit').then(setEntries).catch(() => showToast('خطا در دریافت گزارش', 'error'));
  }, []);
  return (
    <div className={CARD} dir="rtl">
      <div className="overflow-x-auto">
        <table className="w-full text-sm text-right">
          <thead className={HEAD}><tr>{['زمان', 'مدیر', 'کار', 'مورد', 'جزئیات'].map((h) => <th key={h} className={CELL}>{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-gray-200 dark:divide-white/10">
            {entries?.map((e) => (
              <tr key={e.id}>
                <td className={`${CELL} whitespace-nowrap`}>{formatEventDate(e.createdAt)}</td>
                <td className={CELL}>{e.actorName ?? '-'}</td>
                <td className={CELL}>{ACTIONS[e.action] ?? e.action}</td>
                <td className={CELL}><bdi dir="ltr">{e.target}</bdi></td>
                <td className={CELL}><bdi dir="ltr" className="text-xs break-all">{e.details ? JSON.stringify(e.details) : ''}</bdi></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {entries?.length === 0 && <p className="p-6 text-center text-gray-500">هنوز کاری ثبت نشده است.</p>}
    </div>
  );
}
