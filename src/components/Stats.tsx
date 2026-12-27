/** Key figures in one quiet card: label above, number below, all in the same neutral style. */
export function Stats({ items }: { items: { label: string; value: string }[] }) {
  return (
    <dl className="card border rounded-2xl grid grid-cols-2 md:grid-cols-4 overflow-hidden">
      {items.map((item, i) => (
        <div key={item.label} className={`p-4 border-[var(--line)] ${i % 2 ? 'border-r' : ''} ${i > 1 ? 'border-t' : ''} md:border-t-0 ${i ? 'md:border-r' : ''}`}>
          <dt className="text-sm text-gray-500">{item.label}</dt>
          <dd className="mt-1 text-xl font-bold text-gray-900 dark:text-gray-100 truncate">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
