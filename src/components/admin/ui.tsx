import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';

export const CARD = 'bg-white/90 dark:bg-surface border border-gray-300 dark:border-white/20 rounded-xl overflow-hidden shadow-sm';
export const HEAD = 'bg-gray-100 dark:bg-surface-2 text-gray-600 dark:text-gray-300 font-medium';
export const CELL = 'px-4 py-3';

const STATUS: Record<string, [label: string, style: string]> = {
  PUBLISHED: ['منتشر شده', 'bg-teal-600/20 dark:bg-accent/20 text-teal-700 dark:text-accent'],
  DRAFT: ['پیش‌نویس', 'bg-amber-500/20 text-amber-800 dark:text-amber-300'],
  CANCELLED: ['لغو شده', 'bg-red-500/15 text-red-700 dark:text-red-300'],
};

export function StatusBadge({ status, draftLabel }: { status: string; draftLabel?: string }) {
  const [label, style] = STATUS[status] ?? [status, 'bg-gray-200 dark:bg-white/10'];
  return <span className={`px-2 py-1 rounded-md text-xs font-bold whitespace-nowrap ${style}`}>{status === 'DRAFT' && draftLabel ? draftLabel : label}</span>;
}

export function Action({ label, onClick, danger, children }: { label: string; onClick: () => void; danger?: boolean; children: ReactNode }) {
  return (
    <button
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`p-1.5 rounded-lg ${danger ? 'bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20' : 'bg-teal-600/10 text-teal-700 dark:bg-accent/10 dark:text-accent hover:bg-teal-600/20 dark:hover:bg-accent/20'}`}
    >
      {children}
    </button>
  );
}

export function SearchBox({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  return (
    <div className="relative">
      <Search className="absolute right-3 top-2.5 w-4 h-4 text-gray-500 dark:text-gray-400" />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full pr-9 pl-3 py-2 text-sm rounded-xl border border-gray-300 dark:border-white/20 bg-white dark:bg-surface-2 text-gray-900 dark:text-gray-100"
      />
    </div>
  );
}

export function Pager({ page, total, pageSize, onChange }: { page: number; total: number; pageSize: number; onChange: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages === 1) return null;
  const button = 'p-2 rounded-lg border border-gray-300 dark:border-white/20 disabled:opacity-40';
  return (
    <div className="flex items-center justify-center gap-4 p-3 text-sm">
      <button aria-label="صفحه قبل" className={button} disabled={page <= 1} onClick={() => onChange(page - 1)}><ChevronRight className="w-4 h-4" /></button>
      <span>صفحه {page.toLocaleString('fa-IR')} از {pages.toLocaleString('fa-IR')}</span>
      <button aria-label="صفحه بعد" className={button} disabled={page >= pages} onClick={() => onChange(page + 1)}><ChevronLeft className="w-4 h-4" /></button>
    </div>
  );
}
