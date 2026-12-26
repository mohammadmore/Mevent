import { Overlay } from '../Overlay';
import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { availableIcons } from '../../lib/icons';
import { useEscape } from '../../lib/useEscape';
import { ListInput } from '../ListInput';

type IconRule = { icon: string; tags: string[] };

/** Which background icon goes with which words in an event's tags. Saved with the rest of the settings. */
export function BgIconsDialog({ value, onChange, onClose }: { value: IconRule[]; onChange: (rules: IconRule[]) => void; onClose: () => void }) {
  const unused = Object.keys(availableIcons).filter(name => !value.some(r => r.icon === name));
  const [picked, setPicked] = useState('');
  useEscape(true, onClose);
  const add = () => {
    const icon = picked && unused.includes(picked) ? picked : unused[0];
    if (icon) { onChange([{ icon, tags: [] }, ...value]); setPicked(''); }
  };
  return (
    <Overlay className="fixed inset-0 z-[200] bg-black/60 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="آیکون‌های پس‌زمینه" dir="rtl" onClick={onClose}>
      <div className="glass-strong border rounded-2xl w-full max-w-xl max-h-[85vh] flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-white/10">
          <div>
            <h3 className="font-bold text-gray-900 dark:text-gray-100">آیکون‌های پس‌زمینه</h3>
            <p className="text-xs text-gray-500 mt-1">هر رویداد آیکونی می‌گیرد که کلمه‌هایش به برچسب‌های آن نزدیک‌تر است. کلمه‌ها را با کاما جدا کنید.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="بستن" className="p-2 text-gray-500"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-4 flex gap-2 border-b border-gray-200 dark:border-white/10">
          <select aria-label="آیکون تازه" value={picked} onChange={e => setPicked(e.target.value)} className="flex-1 px-3 py-2.5 border rounded-xl text-sm glass" dir="ltr">
            <option value="">{unused.length ? 'انتخاب آیکون' : 'همه آیکون‌ها در فهرست‌اند'}</option>
            {unused.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
          <button type="button" onClick={add} disabled={!unused.length} className="px-4 rounded-xl bg-teal-600 dark:bg-[#7C3AED] text-white text-sm font-bold flex items-center gap-1 disabled:opacity-50"><Plus className="w-4 h-4" /> افزودن</button>
        </div>
        <ul className="p-4 space-y-3 overflow-y-auto">
          {value.map(rule => {
            const Icon = availableIcons[rule.icon];
            return (
              <li key={rule.icon} className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-xl glass-soft flex items-center justify-center shrink-0 text-teal-600 dark:text-[#C4B5FD]" title={rule.icon}>{Icon ? <Icon className="w-5 h-5" /> : '؟'}</span>
                <ListInput value={rule.tags} onChange={tags => onChange(value.map(r => (r.icon === rule.icon ? { ...r, tags } : r)))} className="flex-1 min-w-0 px-3 py-2 border rounded-lg text-sm glass" placeholder="موسیقی، کنسرت" />
                <button type="button" onClick={() => onChange(value.filter(r => r.icon !== rule.icon))} aria-label={`حذف آیکون ${rule.icon}`} className="p-2 text-red-500"><Trash2 className="w-4 h-4" /></button>
              </li>
            );
          })}
        </ul>
        <div className="p-4 border-t border-gray-200 dark:border-white/10 flex items-center justify-between gap-3">
          <p className="text-xs text-gray-500">برای ثبت نهایی، «ذخیره تمام تنظیمات» را بزنید.</p>
          <button type="button" onClick={onClose} className="px-5 py-2 rounded-xl glass-soft text-sm font-bold">تمام</button>
        </div>
      </div>
    </Overlay>
  );
}
