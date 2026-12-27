import { Copy, KeyRound } from 'lucide-react';
import { showToast } from '../lib/apiClient';

/** Shows a new recovery code. It cannot be shown again: the server stores only its hash. */
export function RecoveryCode({ code, onDone, doneLabel, forName }: { code: string; onDone: () => void; doneLabel: string; /** An admin made it for someone else. */ forName?: string }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      showToast('کد بازیابی کپی شد.', 'success');
    } catch {
      showToast('کپی نشد. کد رو دستی یادداشت کن.', 'error');
    }
  };

  return (
    <div className="space-y-4 text-right">
      <h2 className="font-bold text-lg text-gray-900 dark:text-gray-100 flex items-center gap-2">
        <KeyRound className="w-5 h-5 text-brand-600 dark:text-brand-300" /> {forName ? `کد بازیابی حساب «${forName}»` : 'کد بازیابی حسابت'}
      </h2>
      <p className="text-sm leading-relaxed text-gray-700 dark:text-gray-300">
        {forName ? 'این کد را از راهی امن به صاحب حساب بدهید تا با آن رمز تازه بگذارد. دوباره نمایش داده نمی‌شود.' : <>
        اگه رمزت رو فراموش کنی، با این کد رمز تازه می‌ذاری. همین حالا یه جای امن یادداشتش کن؛ دوباره نشونش نمی‌دیم.
        </>}
      </p>
      <div className="flex items-center gap-2 card border rounded-xl p-3">
        <code dir="ltr" data-testid="recovery-code" className="flex-1 min-w-0 text-center text-xs sm:text-base font-medium sm:tracking-wider whitespace-nowrap select-all text-gray-900 dark:text-gray-100">{code}</code>
        <button type="button" aria-label="کپی کد بازیابی" onClick={copy} className="p-2.5 rounded-xl text-brand-600 dark:text-brand-300 hover:bg-brand-600/10">
          <Copy className="w-5 h-5" />
        </button>
      </div>
      <button type="button" onClick={onDone} className="w-full py-3 rounded-xl font-semibold bg-brand-600 dark:bg-brand-700 text-white">{doneLabel}</button>
    </div>
  );
}
