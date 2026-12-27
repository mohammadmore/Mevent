import React from 'react';
import { ChevronDown } from 'lucide-react';

/** A titled part of a long form. Optional parts start closed, so the form stays short. */
export function FormSection({ title, hint, optional, defaultOpen, children }: { title: string; hint?: string; optional?: boolean; defaultOpen?: boolean; children: React.ReactNode }) {
  if (optional) {
    return (
      <details open={defaultOpen} className="group/section border-t border-[var(--line)]">
        <summary className="list-none [&::-webkit-details-marker]:hidden cursor-pointer min-h-[56px] py-3 flex items-center justify-between gap-3 rounded-xl">
          <span>
            <span className="block font-bold text-gray-900 dark:text-gray-100">{title} <span className="text-sm font-normal text-gray-500">(اختیاری)</span></span>
            {hint && <span className="block text-sm text-gray-500 mt-0.5">{hint}</span>}
          </span>
          <ChevronDown className="w-5 h-5 text-gray-400 shrink-0 group-open/section:rotate-180" />
        </summary>
        <div className="space-y-5 pt-2 pb-6">{children}</div>
      </details>
    );
  }
  return (
    <section className="border-t border-[var(--line)] first:border-t-0 pt-5 first:pt-0 pb-6 space-y-5">
      <h3 className="font-bold text-gray-900 dark:text-gray-100">{title}</h3>
      {children}
    </section>
  );
}
