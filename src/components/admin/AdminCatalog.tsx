import { useState, type ComponentType } from 'react';
import { Check, Edit, EyeOff, Trash2, X } from 'lucide-react';
import type { EntityStatus } from '../../types';
import { Action, CARD, CELL, HEAD, StatusBadge } from './ui';
import { adminSend } from './usePagedList';

export interface CatalogItem {
  id: number;
  name?: string;
  title?: string;
  status: EntityStatus;
}

interface AdminCatalogProps {
  kind: 'places' | 'chains' | 'vibes' | 'flows';
  label: string;
  items: CatalogItem[];
  /** One more column, such as the kind of place. */
  detail?: { label: string; of: (item: any) => string | null | undefined };
  Form: ComponentType<any>;
  onChanged: () => void;
}

/** Entries that wait for approval come first. */
export function AdminCatalog({ kind, label, items, detail, Form, onChanged }: AdminCatalogProps) {
  const [editing, setEditing] = useState<CatalogItem | null>(null);
  const nameOf = (item: CatalogItem) => item.name ?? item.title ?? '';

  const setStatus = async (item: CatalogItem, status: EntityStatus) => {
    if (await adminSend('PUT', `/api/${kind}/${item.id}`, { status })) onChanged();
  };
  const remove = async (item: CatalogItem) => {
    if (!confirm(`«${nameOf(item)}» برای همیشه حذف شود؟ رویدادها باقی می‌مانند.`)) return;
    if (await adminSend('DELETE', `/api/${kind}/${item.id}`)) onChanged();
  };

  if (editing) {
    return (
      <div className={`${CARD} p-6 relative`} dir="rtl">
        <button aria-label="بستن" onClick={() => setEditing(null)} className="absolute top-4 left-4 p-2 rounded-full text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/10"><X className="w-5 h-5" /></button>
        <h3 className="font-bold text-lg mb-4 text-olive dark:text-gray-100">ویرایش {label}: {nameOf(editing)}</h3>
        <Form isAdmin initialData={editing} onSuccess={() => { setEditing(null); onChanged(); }} />
      </div>
    );
  }
  const sorted = [...items].sort((a, b) => Number(b.status === 'DRAFT') - Number(a.status === 'DRAFT'));
  return (
    <div className={CARD} dir="rtl">
      <div className="overflow-x-auto">
        <table className="w-full text-sm text-right">
          <thead className={HEAD}>
            <tr>{['نام', ...(detail ? [detail.label] : []), 'وضعیت', 'عملیات'].map((h) => <th key={h} className={CELL}>{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-white/10">
            {sorted.map((item) => (
              <tr key={item.id}>
                <td className={`${CELL} font-bold text-gray-900 dark:text-gray-100`}>{nameOf(item)}</td>
                {detail && <td className={CELL}>{detail.of(item) || '-'}</td>}
                <td className={CELL}><StatusBadge status={item.status} draftLabel="در انتظار تایید" /></td>
                <td className={CELL}>
                  <div className="flex gap-2">
                    {item.status === 'PUBLISHED'
                      ? <Action label="پنهان کردن" onClick={() => setStatus(item, 'DRAFT')}><EyeOff className="w-4 h-4" /></Action>
                      : <Action label="تایید و انتشار" onClick={() => setStatus(item, 'PUBLISHED')}><Check className="w-4 h-4" /></Action>}
                    <Action label="ویرایش" onClick={() => setEditing(item)}><Edit className="w-4 h-4" /></Action>
                    <Action label="حذف" danger onClick={() => remove(item)}><Trash2 className="w-4 h-4" /></Action>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {items.length === 0 && <p className="p-6 text-center text-gray-500">موردی ثبت نشده است.</p>}
    </div>
  );
}
