import { useState } from 'react';
import { Ban, KeyRound, RotateCcw } from 'lucide-react';
import type { Role, User } from '../../types';
import { showToast } from '../../lib/apiClient';
import type { SignIn } from '../../lib/AuthContext';
import { SIGNUP_LABELS } from '../../lib/identifiers';
import { Action, CARD, CELL, HEAD, Pager, SearchBox } from './ui';
import { adminSend, usePagedList } from './usePagedList';

type AdminUser = User & { signIn: SignIn; blockedAt: string | null };

export function AdminUsers() {
  const list = usePagedList<AdminUser>('/api/admin/users');
  const [code, setCode] = useState<{ name: string; recoveryCode: string } | null>(null);

  const changeRole = async (user: AdminUser, role: string) => {
    if (await adminSend('PUT', `/api/admin/users/${user.id}/role`, { role })) showToast('نقش کاربر تغییر کرد.', 'success');
    list.reload();
  };
  const toggleBlock = async (user: AdminUser) => {
    const blocked = !user.blockedAt;
    if (blocked && !confirm(`حساب «${user.name}» مسدود شود؟ از همه دستگاه‌ها خارج می‌شود.`)) return;
    if (await adminSend('PUT', `/api/admin/users/${user.id}/block`, { blocked })) list.reload();
  };
  const renewCode = async (user: AdminUser) => {
    if (!confirm(`برای «${user.name}» کد بازیابی تازه ساخته شود؟ کد پیشین از کار می‌افتد. پیش از دادن کد، مطمئن شوید درخواست‌کننده صاحب حساب است.`)) return;
    const res = await adminSend('POST', `/api/admin/users/${user.id}/recovery-code`);
    if (res) setCode({ name: user.name, recoveryCode: res.data.recoveryCode });
  };

  return (
    <div className="space-y-4" dir="rtl">
      <SearchBox label="جستجوی نام، ایمیل، شماره یا نام کاربری" value={list.query} onChange={list.search} />
      {code && (
        <div role="status" className="p-4 rounded-xl border border-teal-600/40 dark:border-accent/40 text-sm space-y-2">
          <p>کد بازیابی تازه «{code.name}». آن را از راهی امن به صاحب حساب بدهید؛ دوباره نمایش داده نمی‌شود:</p>
          <code dir="ltr" className="block text-center font-bold select-all">{code.recoveryCode}</code>
          <button onClick={() => setCode(null)} className="text-teal-700 dark:text-accent font-bold">بستن</button>
        </div>
      )}
      <div className={CARD}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-right">
            <thead className={HEAD}>
              <tr>{['شناسه', 'نام', 'روش ورود', 'نقش', 'عملیات'].map((h) => <th key={h} className={CELL}>{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-white/10">
              {list.data.map((user) => (
                <tr key={user.id} className={user.blockedAt ? 'opacity-60' : ''}>
                  <td className={CELL}>{user.id.toLocaleString('fa-IR', { useGrouping: false })}</td>
                  <td className={`${CELL} font-bold text-gray-900 dark:text-gray-100`}>
                    {user.name}
                    {user.blockedAt && <span className="mr-2 text-xs text-red-600 dark:text-red-400">مسدود</span>}
                  </td>
                  <td className={`${CELL} text-gray-700 dark:text-gray-300`}>
                    <span className="block text-xs">{user.signIn ? SIGNUP_LABELS[user.signIn.method] : 'گوگل'}</span>
                    <bdi dir="ltr">{user.signIn?.identifier ?? user.email ?? '-'}</bdi>
                  </td>
                  <td className={CELL}>
                    <select
                      aria-label={`نقش ${user.name}`}
                      value={user.role}
                      onChange={(e) => changeRole(user, e.target.value as Role)}
                      className="bg-white dark:bg-surface border border-gray-300 dark:border-white/20 text-gray-700 dark:text-gray-300 text-xs rounded-lg p-1.5"
                    >
                      <option value="USER">کاربر عادی</option>
                      <option value="ORGANIZER">برگزارکننده</option>
                      <option value="ADMIN">مدیر سیستم</option>
                    </select>
                  </td>
                  <td className={CELL}>
                    <div className="flex gap-2">
                      {user.signIn && <Action label="ساخت کد بازیابی" onClick={() => renewCode(user)}><KeyRound className="w-4 h-4" /></Action>}
                      <Action label={user.blockedAt ? 'رفع مسدودی' : 'مسدود کردن'} danger={!user.blockedAt} onClick={() => toggleBlock(user)}>
                        {user.blockedAt ? <RotateCcw className="w-4 h-4" /> : <Ban className="w-4 h-4" />}
                      </Action>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {list.data.length === 0 && <p className="p-6 text-center text-gray-500">کاربری پیدا نشد.</p>}
        <Pager page={list.page} total={list.total} pageSize={list.pageSize} onChange={list.setPage} />
      </div>
    </div>
  );
}
