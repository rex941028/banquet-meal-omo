import Link from 'next/link';
import type { ProductWithStock } from '@/types/domain';
import { formatTWD } from '@/lib/utils';
import { ProductVisual } from '@/components/common/product-visual';
import { AddToCart } from './add-to-cart';
import { FavoriteButton } from './favorite-button';

export function stockText(available: number): string {
  if (available <= 0) return '已售完';
  return available <= 3 ? `只剩 ${available} 份` : '現貨供應';
}

/** `favorited` and `back` turn on the 收藏 button (3.2); leave them out where saving makes no sense. */
export function ProductCard({ product, favorited, back }: { product: ProductWithStock; favorited?: boolean; back?: string }) {
  const soldOut = product.available <= 0;
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-3xl bg-card shadow-[0_1px_0_var(--border)]">
      {back ? <FavoriteButton productId={product.id} slug={product.slug} name={product.name} favorited={Boolean(favorited)} back={back} className="absolute top-2 right-2 z-10" /> : null}
      <Link href={`/products/${product.slug}`} className="block aspect-[4/3] overflow-hidden" aria-label={`查看 ${product.name}`}>
        <ProductVisual product={product} className="transition-transform duration-300 group-hover:scale-[1.03]" />
      </Link>
      <div className="flex flex-1 flex-col gap-1.5 px-3 pt-2.5 pb-3">
        <Link href={`/products/${product.slug}`} className="font-serif text-[17px] leading-snug text-foreground hover:text-primary">
          {product.name}
        </Link>
        <span className={soldOut || product.available <= 3 ? 'text-[13px] text-primary-hover' : 'text-[13px] text-muted'}>
          {product.servings}・{stockText(product.available)}
        </span>
        {product.preorder ? (
          <Link href={`/preorder/${product.preorder.campaignId}`} className="text-[13px] font-bold text-primary-hover">
            預購中・{product.preorder.remaining > 0 ? `剩 ${product.preorder.remaining} 份` : '已額滿'}
          </Link>
        ) : null}
        <div className="mt-auto flex items-center justify-between">
          <strong className="text-lg">{formatTWD(product.price)}</strong>
          <AddToCart slug={product.slug} name={product.name} compact disabled={soldOut} />
        </div>
      </div>
    </article>
  );
}

export function ProductGrid({ products, favoriteIds, back }: { products: ProductWithStock[]; favoriteIds?: ReadonlySet<string>; back?: string }) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4">
      {products.map((p) => (
        <ProductCard key={p.id} product={p} favorited={favoriteIds?.has(p.id)} back={back} />
      ))}
    </div>
  );
}
