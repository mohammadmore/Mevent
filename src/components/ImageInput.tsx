import { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { uploadImage } from '../lib/upload';

/** The address of a picture: pasted, or uploaded from the device. */
export function ImageInput({ value, onChange, label, className = '' }: { value: string; onChange: (url: string) => void; label: string; className?: string }) {
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const pick = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try { onChange(await uploadImage(file)); } catch { /* toast shown */ } finally { setBusy(false); }
  };
  return (
    <div className="flex items-center gap-2">
      {value && <img src={value} alt="" className="w-11 h-11 rounded-lg object-cover shrink-0" />}
      <input type="text" inputMode="url" dir="ltr" aria-label={label} placeholder="https://..." value={value || ''} onChange={(e) => onChange(e.target.value)}
        className={className || 'flex-1 min-w-0 px-3 py-2.5 border border-gray-200 dark:border-white/10 rounded-xl glass-soft text-left text-gray-900 dark:text-white'} />
      <button type="button" disabled={busy} onClick={() => picker.current?.click()} className="shrink-0 min-h-[44px] px-3 rounded-xl glass-soft border text-sm font-bold flex items-center gap-1.5 disabled:opacity-50">
        <Upload className="w-4 h-4" /> {busy ? 'در حال آپلود...' : 'آپلود'}
      </button>
      <input ref={picker} type="file" accept="image/*" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}
