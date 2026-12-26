/** The state of an event or a piece of content, as its owner and the admins read it. */
const STATUS: Record<string, { label: string; cls: string }> = {
  PUBLISHED: { label: 'منتشر شده', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300' },
  DRAFT: { label: 'پیش‌نویس', cls: 'bg-gray-200 text-gray-700 dark:bg-white/10 dark:text-gray-300' },
  PENDING: { label: 'در انتظار بررسی', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300' },
  REJECTED: { label: 'رد شده', cls: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300' },
  HIDDEN: { label: 'پنهان شده', cls: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300' },
  CANCELLED: { label: 'لغو شده', cls: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300' },
};
export const contentStatus = (status: string | null | undefined) => STATUS[status || 'PUBLISHED'] || STATUS.DRAFT;
