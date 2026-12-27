import React, { useEffect, useState } from 'react';
import { subscribeToToasts } from '../lib/apiClient';
import { AlertCircle, CheckCircle2, Info, AlertTriangle, X } from 'lucide-react';

interface ToastItem {
  id: string;
  text: string;
  type: 'success' | 'error' | 'info' | 'warning';
}

export const ToastContainer: React.FC = () => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    const unsubscribe = subscribeToToasts(({ text, type }) => {
      const id = Math.random().toString(36).substring(2, 9);
      // The same message fired twice in a row (e.g. two failed requests) is shown once; at most 4 at a time.
      setToasts(prev => prev.some(t => t.text === text) ? prev : [...prev.slice(-3), { id, text, type }]);

      setTimeout(() => {
        setToasts(prev => prev.filter(t => t.id !== id));
      }, 4000);
    });

    return unsubscribe;
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-24 md:bottom-6 right-4 left-4 sm:left-auto sm:right-6 sm:w-96 z-[400] flex flex-col gap-2 pointer-events-none"
      role="status"
      aria-live="polite"
      dir="rtl">
      {toasts.map(toast => {
        const icons = {
          success: <CheckCircle2 className="w-5 h-5 text-emerald-400 dark:text-emerald-600 shrink-0" />,
          error: <AlertCircle className="w-5 h-5 text-red-400 dark:text-red-600 shrink-0" />,
          warning: <AlertTriangle className="w-5 h-5 text-amber-400 dark:text-amber-600 shrink-0" />,
          info: <Info className="w-5 h-5 text-brand-300 dark:text-brand-800 shrink-0" />,
        };

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-center justify-between p-3.5 rounded-xl bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900 shadow-xl animate-in slide-in-from-bottom-4 duration-300`}
          >
            <div className="flex items-center gap-2.5">
              {icons[toast.type]}
              <span className="text-sm font-medium leading-relaxed">{toast.text}</span>
            </div>
            <button
              onClick={() => setToasts(prev => prev.filter(t => t.id !== toast.id))}
              aria-label="بستن پیام" className="opacity-70 hover:opacity-100 p-1 rounded-xl"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
