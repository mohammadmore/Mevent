import { useState } from 'react';
import { CalendarX, Edit, Trash2, X } from 'lucide-react';
import type { Event } from '../../types';
import EventForm from '../EventForm';
import { Action, CARD, CELL, HEAD, Pager, SearchBox, StatusBadge } from './ui';
import { adminSend, usePagedList } from './usePagedList';

export function AdminEvents() {
  const list = usePagedList<Event & { organizerName: string | null }>('/api/admin/events');
  const [editing, setEditing] = useState<Event | null>(null);

  const cancel = async (event: Event) => {
    if (!confirm(`«${event.title}» لغو شود؟ به شرکت‌کنندگان خبر داده می‌شود و بلیت‌ها در نوبت بازپرداخت می‌روند.`)) return;
    if (await adminSend('PUT', `/api/events/${event.id}`, { status: 'CANCELLED' })) list.reload();
  };
  const remove = async (event: Event) => {
    if (!confirm(`«${event.title}» برای همیشه حذف شود؟`)) return;
    if (await adminSend('DELETE', `/api/events/${event.id}`)) list.reload();
  };

  if (editing) {
    return (
      <div className={`${CARD} p-6 relative`} dir="rtl">
        <button aria-label="بستن" onClick={() => setEditing(null)} className="absolute top-4 left-4 p-2 rounded-full text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/10"><X className="w-5 h-5" /></button>
        <h3 className="font-bold text-lg mb-4 text-olive dark:text-gray-100">ویرایش رویداد: {editing.title}</h3>
        <EventForm isAdmin initialData={editing} onSuccess={() => { setEditing(null); list.reload(); }} />
      </div>
    );
  }
  return (
    <div className="space-y-4" dir="rtl">
      <SearchBox label="جستجوی عنوان یا برگزارکننده" value={list.query} onChange={list.search} />
      <div className={CARD}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-right">
            <thead className={HEAD}>
              <tr>{['شناسه', 'عنوان', 'برگزارکننده', 'وضعیت', 'عملیات'].map((h) => <th key={h} className={CELL}>{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-white/10">
              {list.data.map((event) => (
                <tr key={event.id}>
                  <td className={CELL}>{event.id.toLocaleString('fa-IR', { useGrouping: false })}</td>
                  <td className={`${CELL} font-bold text-gray-900 dark:text-gray-100`}>{event.title}</td>
                  <td className={CELL}>{event.organizerName || '-'}</td>
                  <td className={CELL}><StatusBadge status={event.status} /></td>
                  <td className={CELL}>
                    <div className="flex gap-2">
                      <Action label="ویرایش" onClick={() => setEditing(event)}><Edit className="w-4 h-4" /></Action>
                      {event.status === 'PUBLISHED' && <Action label="لغو رویداد" danger onClick={() => cancel(event)}><CalendarX className="w-4 h-4" /></Action>}
                      <Action label="حذف" danger onClick={() => remove(event)}><Trash2 className="w-4 h-4" /></Action>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {list.data.length === 0 && <p className="p-6 text-center text-gray-500">رویدادی پیدا نشد.</p>}
        <Pager page={list.page} total={list.total} pageSize={list.pageSize} onChange={list.setPage} />
      </div>
    </div>
  );
}
