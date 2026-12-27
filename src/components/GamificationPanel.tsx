import React, { useState, useEffect } from 'react';
import { Copy, Award, Share2, History } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import { Avatar } from './Avatar';
import { api, showToast } from '../lib/apiClient';
import { absoluteUrl } from '../lib/router';
import { pNum, timeAgo, formatToman } from '../lib/format';

const REASONS: Record<string, string> = {
  RSVP: 'ثبت‌نام در رویداد', RSVP_REMOVED: 'لغو ثبت‌نام', RSVP_CANCELLED: 'لغو ثبت‌نام',
  SAVE: 'نشان کردن رویداد', SAVE_REMOVED: 'حذف نشان', VIEW: 'مشاهده رویداد', SHARE: 'اشتراک‌گذاری رویداد',
  SHARE_REMOVED: 'حذف امتیاز اشتراک‌گذاری', FRIEND_TICKET_REMOVED: 'لغو بلیت دوست',
  FRIEND_TICKET: 'خرید بلیت برای دوست', TICKET_DISCOUNT: 'تخفیف بلیت', POINTS_REFUND: 'بازگشت امتیاز',
  INVITE_ACCEPTED: 'عضویت دوست دعوت‌شده', INVITE_JOINED: 'هدیه عضویت با دعوت', ADMIN_ADJUSTMENT: 'تنظیم توسط مدیر',
};

interface PointsData {
  points: number;
  inviteCode: string | null;
  level: { name: string; progress: number; next: { name: string; pointsNeeded: number } | null };
  redeem: { pointValueToman: number; maxShare: number };
  history: { id: number; delta: number; reason: string; createdAt: string }[];
}

export default function GamificationPanel() {
  const { dbUserId } = useAuth();
  const [leaderboard, setLeaderboard] = useState<any[] | null>(null);
  const [data, setData] = useState<PointsData | null>(null);

  useEffect(() => {
    api<{ data: any[] }>('/api/users/leaderboard', { silent: true }).then(d => setLeaderboard(d.data)).catch(() => setLeaderboard([]));
    api<{ data: PointsData }>('/api/users/me/points', { silent: true }).then(d => setData(d.data)).catch(() => {});
  }, []);

  const inviteLink = data?.inviteCode ? absoluteUrl(`/invite/${data.inviteCode}`) : '';

  const shareInvite = async () => {
    if (!inviteLink) return;
    const text = 'با این لینک عضو می‌ونت شو و ۵۰ امتیاز هدیه بگیر!';
    if (navigator.share) {
      navigator.share({ title: 'دعوت به می‌ونت', text, url: inviteLink }).catch(() => {});
    } else {
      await navigator.clipboard.writeText(inviteLink).catch(() => {});
      showToast('لینک دعوت کپی شد. با عضویت هر دوست ۱۰۰ امتیاز می‌گیری.', 'success');
    }
  };

  return (
    <div className="space-y-6">
      <div className="brand-fill text-white rounded-2xl p-4 sm:p-6 shadow-lg grid md:grid-cols-[minmax(0,1fr)_220px] gap-6">
        <div className="min-w-0">
          <h3 className="text-lg font-bold ">دوستات رو بیار، امتیاز بگیر</h3>
          <p className="text-sm leading-7 text-white/90 mt-1 mb-4">
            با عضویت هر دوست تو ۱۰۰ و اون ۵۰ امتیاز می‌گیره. هر امتیاز {pNum(data?.redeem.pointValueToman ?? 10)} تومان تخفیف بلیته (تا {pNum(Math.round((data?.redeem.maxShare ?? 0.5) * 100))}٪ مبلغ).
          </p>
          <div className="flex items-center gap-2">
            <span className="flex-1 h-11 leading-[2.75rem] px-3 rounded-xl bg-black/20 border border-white/20 text-sm min-w-0 text-left font-mono select-all overflow-hidden whitespace-nowrap text-ellipsis" dir="ltr">{inviteLink || '...'}</span>
            <button onClick={() => { navigator.clipboard.writeText(inviteLink).then(() => showToast('لینک دعوت کپی شد.', 'success')).catch(() => {}); }} disabled={!inviteLink} aria-label="کپی لینک دعوت" title="کپی" className="bg-white text-brand-700 w-11 h-11 rounded-xl shrink-0 flex items-center justify-center"><Copy className="w-4 h-4" /></button>
            <button onClick={shareInvite} disabled={!inviteLink} aria-label="اشتراک‌گذاری لینک دعوت" title="فرستادن" className="bg-white text-brand-700 w-11 h-11 rounded-xl shrink-0 flex items-center justify-center"><Share2 className="w-4 h-4" /></button>
          </div>
        </div>
        <div className="bg-white/12 border border-white/25 backdrop-blur-md rounded-2xl p-4">
          <p className="text-sm text-white/85">سطح {data?.level.name || '...'}</p>
          <p className="text-2xl font-bold  mt-1">{pNum(data?.points ?? 0)} <span className="text-sm font-normal text-white/85">امتیاز</span></p>
          {data?.level.next && (
            <>
              <div className="h-1.5 bg-white/25 rounded-full mt-3 overflow-hidden"><div className="h-full bg-white" style={{ width: `${Math.round(data.level.progress * 100)}%` }} /></div>
              <p className="text-xs text-white/85 mt-1.5">{pNum(data.level.next.pointsNeeded)} امتیاز تا سطح {data.level.next.name}</p>
            </>
          )}
          {data && <p className="text-xs text-white/85 mt-1.5">{data.points < 0 ? 'امتیاز ثبت‌نام‌های لغوشده پس گرفته شده؛ امتیازهای بعدی اول اون رو جبران می‌کنن.' : `ارزش تخفیف: ${formatToman(data.points * data.redeem.pointValueToman)}`}</p>}
        </div>
      </div>

      {data && data.history.length > 0 && (
        <details className="card rounded-2xl p-4 sm:p-6 border ">
          <summary className="font-bold text-gray-800 dark:text-gray-100 cursor-pointer flex items-center gap-2"><History className="w-5 h-5" /> تاریخچه امتیازها</summary>
          <ul className="mt-4 space-y-2">
            {data.history.map(h => (
              <li key={h.id} className="flex justify-between text-sm">
                <span className="text-gray-700 dark:text-gray-300">{REASONS[h.reason] || h.reason} <span className="text-xs text-gray-500">• {timeAgo(h.createdAt)}</span></span>
                <span className={`font-bold ${h.delta > 0 ? 'text-emerald-600' : 'text-red-500'}`} dir="ltr">{h.delta > 0 ? '+' : ''}{pNum(h.delta)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="card rounded-2xl p-4 sm:p-6 border shadow-sm">
        <h3 className="text-lg font-bold text-gray-800 dark:text-gray-100 mb-4">برترین‌های می‌ونت</h3>
        {leaderboard === null ? (
          <div className="flex justify-center py-10"><div className="w-6 h-6 border-2 border-brand-600 border-t-transparent rounded-full animate-spin" /></div>
        ) : (
          <ol className="divide-y divide-[var(--line)]">
            {leaderboard.map((u, i) => {
              const me = u.id === dbUserId;
              return (
                <li key={u.id} className={`flex items-center justify-between py-2.5`}>
                  <div className="flex items-center gap-3">
                    <span className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm ${i < 3 ? 'text-gray-900 dark:text-gray-100' : 'text-gray-500'}`}>{pNum(i + 1)}</span>
                    <Avatar name={u.name} />
                    <span>
                      <span className="block font-semibold text-sm text-gray-900 dark:text-gray-100">{u.name} {me && <span className="text-xs font-normal text-brand-700 dark:text-brand-300 mr-1">تو</span>}</span>
                      <span className="flex items-center gap-1 mt-0.5 text-xs text-gray-600 dark:text-gray-400"><Award className="w-3 h-3" /> {u.level?.name}</span>
                    </span>
                  </div>
                  <span className="font-semibold text-gray-900 dark:text-gray-100">{pNum(u.points)} <span className="text-xs text-gray-400 font-normal">امتیاز</span></span>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}
