import { useEffect, useState } from 'react';
import { CreditCard, Users, X } from 'lucide-react';
import type { Event } from '../types';
import { apiFetch, errorMessage, showToast } from '../lib/apiClient';
import { PriceWidget } from './PriceWidget';

interface PaymentModalProps {
  event: Event;
  onClose: () => void;
  onPurchased: () => void;
}

export function PaymentModal({ event, onClose, onPurchased }: PaymentModalProps) {
  const [plusOne, setPlusOne] = useState(false);
  const [paying, setPaying] = useState(false);
  // The server refuses sales while no payment method is set up; say so before the button is pressed.
  const [disabled, setDisabled] = useState(false);
  useEffect(() => {
    apiFetch('/api/settings').then((res) => res.json()).then((body) => setDisabled(body.data?.payments_enabled === false)).catch(console.error);
  }, []);
  // For display. The server calculates the amount it charges.
  const total = event.cost + (plusOne ? Math.round(event.cost * 0.9) : 0);

  const pay = async () => {
    setPaying(true);
    try {
      const res = await apiFetch('/api/tickets/buy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventId: event.id, plusOne }),
      });
      if (!res.ok) return showToast(await errorMessage(res, 'خطا در خرید بلیت'), 'error');
      showToast((await res.json()).message, 'success');
      onPurchased();
    } catch {
      showToast('خطا در ارتباط با سرور', 'error');
    } finally {
      setPaying(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="payment-title" className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[110] flex flex-col justify-end md:items-center md:justify-center">
      <div className="bg-white dark:bg-surface w-full md:w-[400px] rounded-t-3xl md:rounded-3xl p-6">
        <div className="flex justify-between items-center mb-6">
          <h3 id="payment-title" className="text-xl font-bold text-olive dark:text-gray-100">خرید بلیت</h3>
          <button aria-label="بستن" onClick={onClose} className="w-8 h-8 bg-teal-50 dark:bg-white/5 rounded-full flex items-center justify-center text-gray-600 dark:text-gray-400 hover:bg-teal-100 dark:hover:bg-white/10">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="bg-gray-100 dark:bg-surface-2 rounded-2xl p-4 border border-gray-200 dark:border-white/10 mb-6">
          <h4 className="font-bold text-gray-900 dark:text-gray-100 mb-2 truncate">{event.title}</h4>
          <div className="flex justify-between text-sm">
            <span className="text-gray-600 dark:text-gray-400">قیمت بلیت:</span>
            <div className="font-bold text-teal-600 dark:text-accent"><PriceWidget cost={event.cost} currency={event.currency} showLabel={false} /></div>
          </div>
        </div>

        <label className="flex flex-col gap-3 cursor-pointer bg-teal-600/10 dark:bg-accent/10 border border-teal-600/20 dark:border-accent/20 rounded-2xl p-4 mb-6">
          <span className="flex items-center justify-between">
            <span className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-teal-600 dark:text-accent" />
              خرید برای دوست (+۱)
            </span>
            <input type="checkbox" className="w-5 h-5 rounded" checked={plusOne} onChange={(e) => setPlusOne(e.target.checked)} />
          </span>
          <span className="text-xs text-teal-600 dark:text-accent leading-relaxed">
            با خرید بلیت برای دوستتان، ۱۰٪ روی بلیت دوم تخفیف بگیرید و ۲۰ امتیاز میونت جایزه بگیرید! این یک راه عالی برای شرکت گروهی در رویدادهاست.
          </span>
        </label>

        <div className="flex justify-between items-center mb-6 px-2">
          <span className="text-gray-700 dark:text-gray-300 font-medium">مبلغ کل قابل پرداخت:</span>
          <div className="text-2xl font-black text-gray-900 dark:text-gray-100">
            <PriceWidget cost={total} currency={event.currency} showLabel={false} />
          </div>
        </div>

        {disabled && <p role="status" className="mb-4 p-3 rounded-xl text-sm bg-amber-500/15 text-amber-900 dark:text-amber-200">پرداخت آنلاین هنوز راه‌اندازی نشده و خرید بلیت فعلا ممکن نیست.</p>}
        <button
          onClick={pay}
          disabled={paying || disabled}
          className="w-full py-4 bg-teal-600 dark:bg-accent text-white dark:text-black hover:bg-teal-700 dark:hover:bg-accent-hover font-bold rounded-xl shadow-lg transition-all disabled:opacity-70 flex items-center justify-center gap-2"
        >
          <CreditCard className="w-5 h-5" />
          {paying ? 'در حال ثبت خرید...' : 'پرداخت آنلاین'}
        </button>
      </div>
    </div>
  );
}
