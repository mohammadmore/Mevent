import DatePicker from 'react-multi-date-picker';
import persian from 'react-date-object/calendars/persian';
import persian_fa from 'react-date-object/locales/persian_fa';
import TimePicker from 'react-multi-date-picker/plugins/time_picker';
import { Clock } from 'lucide-react';

// The value is Tehran wall-clock time ("2026-05-01T18:00"), wherever the device is. The picker works
// in the device's zone, so it gets a Date whose *local* clock reads the same.
const pad = (n: number) => String(n).padStart(2, '0');
const toPicker = (wall: string) => (wall ? new Date(wall) : null);
const fromPicker = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

export function DateTimeField({ label, value, onChange, disabled = false, dateOnly = false, placeholder }: { label: string; value: string; onChange: (wall: string) => void; disabled?: boolean; dateOnly?: boolean; placeholder?: string }) {
  return (
    <div className="relative">
      <span className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{label}</span>
      <DatePicker
        format={dateOnly ? 'YYYY/MM/DD' : 'YYYY/MM/DD HH:mm'}
        calendar={persian}
        locale={persian_fa}
        calendarPosition="bottom-right"
        containerClassName="w-full"
        value={toPicker(value)}
        disabled={disabled}
        plugins={dateOnly ? [] : [<TimePicker key="time" position="bottom" hideSeconds />]}
        onChange={(picked: any) => onChange(picked ? fromPicker(picked.toDate()) : '')}
        render={(text: any, open: any) => (
          <input
            readOnly
            disabled={disabled}
            onClick={disabled ? undefined : open}
            value={text}
            aria-label={label}
            className={`field w-full pl-10 text-right ${disabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}
            dir="rtl"
            placeholder={placeholder || (dateOnly ? 'انتخاب تاریخ' : 'انتخاب تاریخ و ساعت')}
          />
        )}
      />
      <Clock className="absolute left-3 top-8 w-5 h-5 text-gray-400 pointer-events-none" />
    </div>
  );
}
