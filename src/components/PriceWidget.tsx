interface PriceWidgetProps {
  cost: number;
  currency?: string | null;
  className?: string;
  showLabel?: boolean;
}

export function PriceWidget({ cost, currency, className = '', showLabel = true }: PriceWidgetProps) {
  if (cost === 0) return <span className={className}>رایگان</span>;
  const text = currency && currency !== 'IRT'
    ? `${cost.toLocaleString('fa-IR')} ${currency}`
    : `${cost.toLocaleString('fa-IR')} تومان`;
  return (
    <div className={`inline-flex flex-col items-center justify-center leading-tight ${className}`}>
      {showLabel && <span className="text-[10px] opacity-80 font-normal">قیمت:</span>}
      <span className="font-bold text-sm whitespace-nowrap">{text}</span>
    </div>
  );
}
