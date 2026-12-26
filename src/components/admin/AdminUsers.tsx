import React, { useCallback, useEffect, useState } from 'react';
import { Ban, ChevronLeft, ChevronRight, KeyRound, RotateCcw, Search } from 'lucide-react';
import { api, showToast } from '../../lib/apiClient';
import { useAuth } from '../../lib/AuthContext';
import { confirmDialog } from '../../lib/dialog';
import { pNum } from '../../lib/format';
import type { Role } from '../../types';
import { RecoveryCode } from '../RecoveryCode';

interface AdminUser {
  id: number; name: string; email: string | null; phone: string | null; role: Role; blockedAt: string | null;
  signInMethod: string | null; signInName: string | null;
}
interface Page { data: AdminUser[]; total: number; pageSize: number }

const CELL = 'px-4 py-3';

export function AdminUsers() {
  const { dbUserId } = useAuth();
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<Page | null>(null);
  const [code, setCode] = useState<{ name: string; recoveryCode: string } | null>(null);
  const reload = useCallback(() => setVersion(v => v + 1), []);

  // Typing waits a moment before it asks the server; an answer to an older question is dropped.
  useEffect(() => {
    const ac = new AbortController();
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ page: String(page), q: query.trim() });
      api<Page>(`/api/admin/users?${params}`, { signal: ac.signal }).then(setResult).catch(() => {});
    }, query ? 300 : 0);
    return () => { ac.abort(); clearTimeout(timer); };
  }, [query, page, version]);

  const send = async (method: string, path: string, body?: unknown) => {
    try {
      const res = await api<any>(`/api/admin/users/${path}`, { method, body });
      if (res.message) showToast(res.message, 'success');
      return res;
    } catch { return null; /* toast shown */ } finally { reload(); }
  };

  const toggleBlock = async (u: AdminUser) => {
    if (!u.blockedAt && !(await confirmDialog({ title: `مسدود کردن «${u.name}»`, message: 'از همه دستگاه‌ها خارج می‌شود و دیگر نمی‌تواند وارد شود. بلیت‌ها و رویدادهایش باقی می‌مانند.', confirmText: 'مسدود کن', danger: true }))) return;
    send('PUT', `${u.id}/block`, { blocked: !u.blockedAt });
  };
  const renewCode = async (u: AdminUser) => {
    if (!(await confirmDialog({ title: `کد بازیابی تازه برای «${u.name}»`, message: 'کد پیشین از کار می‌افتد. هر کس این کد را داشته باشد صاحب حساب می‌شود؛ پیش از دادن آن مطمئن شوید درخواست‌کننده صاحب حساب است.', confirmText: 'ساخت کد' }))) return;
    const res = await send('POST', `${u.id}/recovery-code`);
    if (res) setCode({ name: u.name, recoveryCode: res.data.recoveryCode });
  };

  const pages = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1;
  const action = 'p-2.5 rounded-lg glass-soft hover:bg-gray-200 dark:hover:bg-white/10 disabled:opacity-40';
  return (
    <div className="space-y-4" dir="rtl">
      <div className="relative">
        <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
        <input type="search" aria-label="جستجوی کاربر" placeholder="نام، شماره، ایمیل، نام کاربری یا شناسه" value={query}
          onChange={e => { setQuery(e.target.value); setPage(1); }} className="w-full pr-10 pl-4 py-3 border rounded-xl text-sm glass outline-none focus:ring-1 focus:ring-teal-600" />
      </div>
      {code && (
        <div role="status" className="glass border rounded-xl p-4">
          <p className="text-sm mb-3 font-bold text-gray-900 dark:text-gray-100">این کد را از راهی امن به «{code.name}» بدهید.</p>
          <RecoveryCode code={code.recoveryCode} onDone={() => setCode(null)} doneLabel="بستن" />
        </div>
      )}
      <div className="glass border border-gray-300 dark:border-white/20 rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-right">
            <thead className="glass-soft text-gray-700 dark:text-gray-300 font-medium border-b border-gray-300 dark:border-white/20">
              <tr>{['شناسه', 'نام', 'راه ورود', 'نقش', 'عملیات'].map(h => <th key={h} className={CELL}>{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-white/10">
              {result?.data.map(u => (
                <tr key={u.id}>
                  <td className={`${CELL} text-gray-500`}>{pNum(u.id)}</td>
                  <td className={`${CELL} font-bold text-gray-900 dark:text-gray-100`}>
                    {u.name}
                    {u.blockedAt && <span className="mr-2 px-2 py-0.5 rounded-md text-xs bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300">مسدود</span>}
                  </td>
                  <td className={`${CELL} text-gray-700 dark:text-gray-300`}>
                    {[...new Set([u.phone, u.signInName, u.email].filter(Boolean))].map(v => <bdi key={v} dir="ltr" className="block">{v}</bdi>)}
                  </td>
                  <td className={CELL}>
                    <select aria-label={`نقش ${u.name}`} value={u.role} disabled={u.id === dbUserId} onChange={e => send('PUT', `${u.id}/role`, { role: e.target.value })}
                      className="glass border border-gray-300 dark:border-white/20 text-gray-700 dark:text-gray-200 text-xs rounded-lg p-2 disabled:opacity-60">
                      <option value="USER">کاربر عادی</option>
                      <option value="ORGANIZER">برگزارکننده</option>
                      <option value="ADMIN">مدیر سیستم</option>
                    </select>
                  </td>
                  <td className={CELL}>
                    {u.id !== dbUserId && (
                      <div className="flex gap-1">
                        <button onClick={() => toggleBlock(u)} aria-label={`${u.blockedAt ? 'رفع مسدودی' : 'مسدود کردن'} ${u.name}`} title={u.blockedAt ? 'رفع مسدودی' : 'مسدود کردن'} className={`${action} ${u.blockedAt ? 'text-teal-600 dark:text-[#C4B5FD]' : 'text-red-600 dark:text-red-400'}`}>
                          {u.blockedAt ? <RotateCcw className="w-4 h-4" /> : <Ban className="w-4 h-4" />}
                        </button>
                        {u.signInMethod && <button onClick={() => renewCode(u)} aria-label={`ساخت کد بازیابی ${u.name}`} title="ساخت کد بازیابی" className={`${action} text-gray-600 dark:text-gray-300`}><KeyRound className="w-4 h-4" /></button>}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {result?.data.length === 0 && <p className="p-6 text-center text-gray-500">کاربری پیدا نشد.</p>}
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
