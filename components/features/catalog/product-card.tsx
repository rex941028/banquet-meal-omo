import Link from 'next/link';
import type { ProductWithStock } from '@/types/domain';
import { cn, formatTWD } from '@/lib/utils';
import { addBlockedReason, cardBadge, splitName, type CardBadge } from '@/lib/products/card';
import { ProductVisual } from '@/components/common/product-visual';
import { AddToCart } from './add-to-cart';
import { FavoriteButton } from './favorite-button';

export function stockText(available: number): string {
  if (available <= 0) return '已售完';
  return available <= 3 ? `只剩 ${available} 份` : '現貨供應';
}

const BADGE_TONE: Record<CardBadge['tone'], string> = {
  soldout: 'bg-foreground text-white',
  low: 'bg-primary text-white',
  preorder: 'bg-[#c58b2a] text-white',
  hot: 'bg-card text-primary-hover ring-1 ring-primary-line',
};

/**
 * US-12.6 menu card: photo (or brand-colour placeholder) in a fixed 4:3 frame, at most one corner
 * badge, small tagline (the category when the name has none) over a bold dish name clamped to two lines, a servings tag, then price and
 * 「加入」 pinned to the bottom so every card in a row lines up.
 * `favorited` and `back` turn on the 收藏 button (3.2); leave them out where saving makes no sense.
 */
export function ProductCard({ product, favorited, back, hot }: { product: ProductWithStock; favorited?: boolean; back?: string; hot?: ReadonlySet<string> }) {
  const soldOut = product.available <= 0;
  const { tagline, dish } = splitName(product.name);
  const badge = cardBadge(product, hot ?? new Set());
  const blocked = addBlockedReason(product);
  return (
    <article data-testid="product-card" className="group relative flex h-full flex-col overflow-hidden rounded-3xl bg-card shadow-[0_1px_0_var(--border)]">
      {back ? <FavoriteButton productId={product.id} slug={product.slug} name={product.name} favorited={Boolean(favorited)} back={back} className="absolute top-2 right-2 z-10" /> : null}
      {badge ? (
        <span data-testid="card-badge" className={cn('absolute top-2.5 left-2.5 z-10 rounded-full px-2.5 py-0.5 text-[12px] font-bold', BADGE_TONE[badge.tone])}>
          {badge.text}
        </span>
      ) : null}
      <Link href={`/products/${product.slug}`} data-testid="card-photo" className="block aspect-[4/3] shrink-0 overflow-hidden" aria-label={`查看 ${product.name}`} tabIndex={-1}>
        <ProductVisual product={{ name: dish, tone: product.tone, imageUrl: product.imageUrl }} brand className={cn('transition-transform duration-300 group-hover:scale-[1.03]', soldOut && 'opacity-60')} />
      </Link>
      <div className="flex flex-1 flex-col gap-1 px-3 pt-2.5 pb-3">
        <Link href={`/products/${product.slug}`} aria-label={product.name} className="flex flex-col text-foreground hover:text-primary">
          <span data-testid="card-tagline" className="min-h-[1.25rem] truncate text-[12px] leading-5 text-muted">{tagline ?? product.category}</span>
          <span data-testid="card-name" title={product.name} className="line-clamp-2 min-h-[2.75rem] font-serif text-[17px] leading-[1.375rem] font-bold">
            {dish}
          </span>
        </Link>
        <span data-testid="card-servings" className="self-start rounded-full bg-primary-soft px-2 py-0.5 text-[12px] text-primary-hover">
          {product.servings}
        </span>
        {product.preorder ? (
          <Link href={`/preorder/${product.preorder.campaignId}`} className="text-[13px] font-bold text-primary-hover">
            預購中・{product.preorder.remaining > 0 ? `剩 ${product.preorder.remaining} 份` : '已額滿'}
          </Link>
        ) : null}
        <div className="mt-auto flex items-center justify-between gap-2 pt-1">
          <strong className="text-lg">{formatTWD(product.price)}</strong>
          <AddToCart slug={product.slug} name={product.name} compact wideLabel="加入" disabled={soldOut} disabledReason={blocked ?? undefined} />
        </div>
      </div>
    </article>
  );
}

export function ProductGrid({ products, favoriteIds, back, hot }: { products: ProductWithStock[]; favoriteIds?: ReadonlySet<string>; back?: string; hot?: ReadonlySet<string> }) {
  return (
    <div className="grid grid-cols-2 items-stretch gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4">
      {products.map((p) => (
        <ProductCard key={p.id} product={p} favorited={favoriteIds?.has(p.id)} back={back} hot={hot} />
      ))}
    </div>
  );
}
