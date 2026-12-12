import Link from 'next/link';
import type { ProductWithStock, ReviewSummary } from '@/types/domain';
import { formatTWD } from '@/lib/utils';
import { ProductVisual } from '@/components/common/product-visual';
import { AddToCart } from './add-to-cart';

export function stockText(available: number): string {
  if (available <= 0) return '已售完';
  return available <= 3 ? `只剩 ${available} 份` : '現貨供應';
}

export function ProductCard({ product, summary }: { product: ProductWithStock; summary?: ReviewSummary }) {
  const soldOut = product.available <= 0;
  return (
    <article className="flex flex-col overflow-hidden rounded-[14px] border border-border bg-card transition-shadow hover:shadow-md">
      <Link href={`/products/${product.slug}`} className="block h-28 md:h-40" aria-label={`查看 ${product.name}`}>
        <ProductVisual product={product} />
      </Link>
      <div className="flex flex-1 flex-col gap-1.5 px-3 pt-2.5 pb-3">
        <Link href={`/products/${product.slug}`} className="font-bold text-foreground hover:text-primary">
          {product.name}
        </Link>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px]">
          <span className={soldOut || product.available <= 3 ? 'text-primary-hover' : 'text-muted'}>
            {product.servings}・{stockText(product.available)}
          </span>
          {summary && summary.count > 0 ? (
            <span className="inline-flex items-center gap-0.5 font-medium text-foreground">
              <span className="text-accent" aria-hidden="true">★</span>
              {summary.averageRating.toFixed(1)}
              <span className="text-muted">({summary.count})</span>
            </span>
          ) : null}
        </div>
        <div className="mt-auto flex items-center justify-between pt-1">
          <strong className="text-lg">{formatTWD(product.price)}</strong>
          <AddToCart slug={product.slug} name={product.name} compact disabled={soldOut} />
        </div>
      </div>
    </article>
  );
}

export function ProductGrid({
  products,
  reviewSummaries,
}: {
  products: ProductWithStock[];
  reviewSummaries?: Record<string, ReviewSummary>;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
      {products.map((p) => (
        <ProductCard key={p.id} product={p} summary={reviewSummaries?.[p.id]} />
      ))}
    </div>
  );
}
