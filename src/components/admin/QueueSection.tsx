import React from 'react';
import { pNum } from '../../lib/format';

/** One queue of the review list. An empty queue takes a single line, so real work stands out. */
export function QueueSection({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  if (count === 0) {
    return (
      <section className="px-4 sm:px-5 min-h-[48px] flex items-center justify-between gap-3 text-sm">
        <h3 className="text-gray-700 dark:text-gray-300">{title}</h3>
        <span className="text-gray-500">موردی نیست</span>
      </section>
    );
  }
  return (
    <section className="p-4 sm:p-5">
      <h3 className="font-bold text-gray-900 dark:text-gray-100 mb-3 flex items-center gap-2">
        {title}
        <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200">{pNum(count)}</span>
      </h3>
      {children}
    </section>
  );
}
