import { Copy, KeyRound } from 'lucide-react';
import { showToast } from '../lib/apiClient';

/** Shows a new recovery code. It cannot be shown again: the server stores only its hash. */
export function RecoveryCode({ code, onDone, doneLabel }: { code: string; onDone: () => void; doneLabel: string }) {
  const copy = () =>
    navigator.clipboard.writeText(code)
      .then(() => showToast('کد بازیابی کپی شد.', 'success'))
      .catch(() => showToast('کپی انجام نشد. کد را دستی یادداشت کنید.', 'error'));

  return (
    <div className="space-y-4 text-right">
      <h2 className="font-bold text-lg text-olive dark:text-gray-100 flex items-center gap-2">
        <KeyRound className="w-5 h-5 text-teal-600 dark:text-accent" /> کد بازیابی حساب شما
      </h2>
      <p className="text-sm leading-relaxed text-gray-700 dark:text-gray-300">
        اگر رمز عبور را فراموش کنید، فقط با این کد می‌توانید رمز تازه بگذارید. همین حالا جایی امن یادداشتش کنید؛ دوباره نمایش داده نمی‌شود.
      </p>
      <div className="flex items-center gap-2 bg-gray-100 dark:bg-surface-2 border border-gray-300 dark:border-white/20 rounded-xl p-3">
        <code dir="ltr" data-testid="recovery-code" className="flex-1 text-center font-bold tracking-wider select-all text-gray-900 dark:text-gray-100">{code}</code>
        <button type="button" aria-label="کپی کد بازیابی" onClick={copy} className="p-2 rounded-lg text-teal-600 dark:text-accent hover:bg-teal-600/10 dark:hover:bg-accent/10">
          <Copy className="w-5 h-5" />
        </button>
      </div>
      <button type="button" onClick={onDone} className="w-full py-3 rounded-xl font-bold bg-teal-600 dark:bg-accent text-white dark:text-black hover:bg-teal-700 dark:hover:bg-accent-hover">
        {doneLabel}
      </button>
    </div>
  );
}
