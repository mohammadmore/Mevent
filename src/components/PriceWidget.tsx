import React from 'react';
import { softPrice } from '../lib/format';

/** Price as people say it ("مجانی", "۱۸۰ هزار تومان"), the same everywhere in the app. */
export function PriceWidget({ cost, currency, className = '' }: { cost: number; currency?: string | null; className?: string; showLabel?: boolean }) {
  return <span className={className}>{softPrice(cost, currency)}</span>;
}
