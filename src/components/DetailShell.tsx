import React, { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';

/** The frame of the festival, vibe and collection pages: a top bar, the picture (when there is one that loads), a title and the text. */
export function DetailShell({ kindLabel, title, description, imageUrl, onBack, children }: { kindLabel: string; title: string; description?: string; imageUrl?: string | null; onBack: () => void; children?: React.ReactNode }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [imageUrl]);
  return (
    <div className="fixed inset-0 page-bg z-[100] overflow-y-auto animate-in slide-in-from-bottom-full duration-300" dir="rtl">
      <div className="sticky top-0 z-10 sheet border-b">
        <div className="max-w-3xl mx-auto h-14 px-4 flex items-center">
          <button onClick={onBack} aria-label="بازگشت" className="w-11 h-11 -mr-2 rounded-xl flex items-center justify-center text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/5"><ArrowRight className="w-5 h-5" /></button>
        </div>
      </div>
      <div className="max-w-3xl mx-auto px-4 pt-4 pb-10 space-y-8">
        <header>
          {imageUrl && !failed && <img src={imageUrl} alt="" onError={() => setFailed(true)} className="w-full aspect-video object-cover rounded-2xl mb-5" />}
          <p className="text-sm text-gray-500">{kindLabel}</p>
          <h1 className="text-2xl font-bold leading-snug text-gray-900 dark:text-gray-100 mt-1">{title}</h1>
          {description && <p className="mt-3 leading-relaxed text-gray-700 dark:text-gray-300 whitespace-pre-wrap">{description}</p>}
        </header>
        {children}
      </div>
    </div>
  );
}
