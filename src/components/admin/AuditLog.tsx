import React, { useEffect, useState } from 'react';
import { api } from '../../lib/apiClient';
import { SIGNUP_LABELS, type SignupMethod } from '../../lib/identifiers';

interface Entry { id: number; actorName: string | null; action: string; target: string | null; details: Record<string, any> | null; createdAt: string }

const ACTIONS: Record<string, string> = {
  'PUT users/:id/role': 'تغییر نقش کاربر',
  'PUT users/:id/block': 'مسدودی کاربر',
  'POST users/:id/recovery-code': 'ساخت کد بازیابی برای کاربر',
  'PUT settings': 'تغییر تنظیمات',
  'PUT site-info': 'تغییر اطلاعات سایت',
  'POST organizer-requests/:id': 'بررسی درخواست برگزارکنندگی',
  'POST kyc/:userId': 'بررسی احراز هویت',
  'POST moderation/:type/:id': 'بررسی محتوا',
  'POST reports/:id': 'بررسی گزارش تخلف',
  'POST refunds/mark-paid': 'ثبت بازپرداخت',
  'DELETE hubs/:id': 'حذف اکیپ',
  'POST places': 'ساخت پاتوق',
  'PUT places/:id': 'ویرایش پاتوق',
  'PUT chains/:id': 'ویرایش زنجیره',
  'PUT vibes/:id': 'ویرایش حال و هوا',
  'PUT flows/:id': 'ویرایش جریان',
  'DELETE cache': 'پاک‌سازی کش',
  'POST sms/retry': 'ارسال دوباره پیامک',
  'POST errors/:id/resolve': 'بستن خطا',
  'POST backups': 'گرفتن پشتیبان',
  'event.cancel': 'لغو رویداد دیگران',
  'event.delete': 'حذف رویداد دیگران',
};
const WORDS: Record<string, string> = {
  USER: 'کاربر عادی', ORGANIZER: 'برگزارکننده', ADMIN: 'مدیر', approve: 'تأیید', reject: 'رد', hide: 'پنهان', restore: 'بازگردانی', dismiss: 'رد گزارش',
};
const KEYS: Record<string, string> = { reason: 'دلیل', title: 'عنوان', eventId: 'رویداد', ids: 'شناسه‌ها', key: 'کلید' };

function describe(e: Entry): string {
  return Object.entries(e.details || {}).map(([k, v]) => {
    if (k === 'blocked') return v ? 'مسدود شد' : 'مسدودی برداشته شد';
    if (k === 'value') return e.details!.key === 'signup_methods' && Array.isArray(v) ? v.map(m => SIGNUP_LABELS[m as SignupMethod] ?? m).join('، ') : '';
    if (k === 'key' && v === 'signup_methods') return 'روش‌های ثبت‌نام';
    const text = WORDS[String(v)] ?? (Array.isArray(v) ? v.join('، ') : String(v));
    return KEYS[k] ? `${KEYS[k]}: ${text}` : text;
  }).filter(Boolean).join(' — ');
}

const when = (iso: string) => new Date(iso).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran', dateStyle: 'medium', timeStyle: 'short' });

export function AuditLog() {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [more, setMore] = useState(false);
  const load = (before?: number) => api<{ data: Entry[]; hasMore: boolean }>(`/api/admin/audit${before ? `?before=${before}` : ''}`)
    .then(d => { setEntries(prev => (before ? [...(prev || []), ...d.data] : d.data)); setMore(d.hasMore); }).catch(() => {});
  useEffect(() => { load(); }, []);

  return (
    <div className="glass border border-gray-300 dark:border-white/20 rounded-xl overflow-hidden shadow-sm" dir="rtl">
      <div className="overflow-x-auto">
        <table className="w-full text-sm text-right text-gray-800 dark:text-gray-200">
          <thead className="glass-soft text-gray-700 dark:text-gray-300 font-medium border-b border-gray-300 dark:border-white/20">
            <tr>{['زمان', 'مدیر', 'کار', 'شناسه مورد', 'جزئیات'].map(h => <th key={h} className="px-4 py-3">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-white/10">
            {entries?.map(e => (
              <tr key={e.id}>
                <td className="px-4 py-3 whitespace-nowrap">{when(e.createdAt)}</td>
                <td className="px-4 py-3">{e.actorName ?? '-'}</td>
                <td className="px-4 py-3">{ACTIONS[e.action] ?? <bdi dir="ltr">{e.action}</bdi>}</td>
                <td className="px-4 py-3"><bdi dir="ltr">{e.target ?? '-'}</bdi></td>
                <td className="px-4 py-3 text-xs">{describe(e)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {entries?.length === 0 && <p className="p-6 text-center text-gray-500">هنوز کاری ثبت نشده است.</p>}
      {more && <button onClick={() => load(entries![entries!.length - 1].id)} className="w-full py-3 text-sm font-bold text-teal-600 dark:text-[#C4B5FD]">موارد قدیمی‌تر</button>}
    </div>
  );
}
