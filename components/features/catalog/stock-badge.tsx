import { stockText } from './product-card';

/** Stock state as a coloured pill: plenty, a few left, or sold out. */
export function StockBadge({ available }: { available: number }) {
  const tone = available <= 0 ? 'bg-subtle text-muted' : available <= 3 ? 'bg-primary-soft text-primary-hover' : 'bg-success-soft text-success';
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[13px] font-bold ${tone}`}>{stockText(available)}</span>;
}
