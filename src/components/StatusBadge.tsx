import { contentStatus } from '../lib/contentStatus';

export function StatusBadge({ status }: { status: string | null | undefined }) {
  const { label, cls } = contentStatus(status);
  return <span className={`inline-block px-2 py-0.5 rounded-md text-xs font-bold whitespace-nowrap ${cls}`}>{label}</span>;
}
