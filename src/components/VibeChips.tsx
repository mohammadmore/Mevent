import React from 'react';
import { MoodIcon } from './MoodIcon';
import { COMPANY, MOODS, isCompany, isMood } from '../lib/moods';

/** Mood and company tags ("مناسب قرار دونفره", "آروم و دنج"); company first, it decides plans. */
export function VibeChips({ vibes, max = 2, className = '' }: { vibes?: string[]; max?: number; className?: string }) {
  if (!vibes?.length) return null;
  const ordered = [...vibes.filter(isCompany), ...vibes.filter(isMood)].slice(0, max);
  return (
    <div className={`flex gap-1.5 flex-wrap ${className}`}>
      {ordered.map(k => {
        const v = isCompany(k) ? COMPANY[k] : MOODS[k as keyof typeof MOODS];
        return (
          <span key={k} className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full soft text-gray-700 dark:text-gray-300">
            <MoodIcon name={k} className="w-3.5 h-3.5" /> {v.label}
          </span>
        );
      })}
    </div>
  );
}

/** Organizer-side picker: which moods and company the event (or place) suits. Optional. */
export function VibePicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const toggle = (k: string) => onChange(value.includes(k) ? value.filter(x => x !== k) : [...value, k]);
  const chip = (k: string, label: string) => (
    <button key={k} type="button" aria-pressed={value.includes(k)} onClick={() => toggle(k)}
      className={`inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-full text-sm border ${value.includes(k) ? 'bg-brand-600 dark:bg-brand-700 text-white border-transparent' : 'card text-gray-700 dark:text-gray-300'}`}>
      <MoodIcon name={k} /> {label}
    </button>
  );
  return (
    <div className="space-y-2">
      <span className="block text-sm font-medium text-gray-700 dark:text-gray-300">حال و هوا (اختیاری)</span>
      <div className="flex flex-wrap gap-2">{Object.entries(MOODS).map(([k, m]) => chip(k, m.label))}</div>
      <span className="block text-sm font-medium text-gray-700 dark:text-gray-300">مناسب برای</span>
      <div className="flex flex-wrap gap-2">{Object.entries(COMPANY).map(([k, c]) => chip(k, c.label))}</div>
      <p className="text-xs text-gray-500">اگر انتخاب نکنید، از روی دسته‌بندی و زمان حدس می‌زنیم. این‌ها کمک می‌کنند آدم‌های مناسب پیدایتان کنند.</p>
    </div>
  );
}
