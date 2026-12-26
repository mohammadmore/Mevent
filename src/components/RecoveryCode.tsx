import { Copy, KeyRound } from 'lucide-react';
import { showToast } from '../lib/apiClient';

/** Shows a new recovery code. It cannot be shown again: the server stores only its hash. */
export function RecoveryCode({ code, onDone, doneLabel, forName }: { code: string; onDone: () => void; doneLabel: string; /** An admin made it for someone else. */ forName?: string }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      showToast('کد بازیابی کپی شد.', 'success');
    } catch {
      showToast('کپی انجام نشد. کد را دستی یادداشت کنید.', 'error');
    }
  };

  return (
    <div className="space-y-4 text-right">
      <h2 className="font-bold text-lg text-[#4C1D95] dark:text-gray-100 flex items-center gap-2">
        <KeyRound className="w-5 h-5 text-teal-600 dark:text-[#C4B5FD]" /> {forName ? `کد بازیابی حساب «${forName}»` : 'کد بازیابی حساب شما'}
      </h2>
      <p className="text-sm leading-relaxed text-gray-700 dark:text-gray-300">
        {forName ? 'این کد را از راهی امن به صاحب حساب بدهید تا با آن رمز تازه بگذارد. دوباره نمایش داده نمی‌شود.' : <>
        اگر رمز عبور را فراموش کنید، با این کد رمز تازه می‌گذارید. همین حالا جایی امن یادداشتش کنید؛ دوباره نمایش داده نمی‌شود.
        </>}
      </p>
      <div className="flex items-center gap-2 glass border rounded-xl p-3">
        <code dir="ltr" data-testid="recovery-code" className="flex-1 min-w-0 text-center text-xs sm:text-base font-bold sm:tracking-wider whitespace-nowrap select-all text-gray-900 dark:text-gray-100">{code}</code>
        <button type="button" aria-label="کپی کد بازیابی" onClick={copy} className="p-2.5 rounded-lg text-teal-600 dark:text-[#C4B5FD] hover:bg-teal-600/10">
          <Copy className="w-5 h-5" />
        </button>
      </div>
      <button type="button" onClick={onDone} className="w-full py-3 rounded-xl font-bold bg-teal-600 dark:bg-[#7C3AED] text-white">{doneLabel}</button>
    </div>
  );
}
