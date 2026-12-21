import Link from 'next/link';
import { formatTWD } from '@/lib/utils';
import { REASON_LABEL, type Related } from '@/lib/recommend/related';
import { ProductVisual } from '@/components/common/product-visual';

/** 「你可能也喜歡」 under the product details; each card says why it is suggested. */
export function RelatedProducts({ items }: { items: Related[] }) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="related-title" className="flex flex-col gap-3 md:col-span-2">
      <h2 id="related-title" className="text-2xl">
        你可能也喜歡
      </h2>
      <ul className="-mx-5 flex snap-x gap-3 overflow-x-auto px-5 pb-1 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-4 md:overflow-visible md:px-0">
        {items.map(({ product, reason }) => (
          <li key={product.id} className="w-[44%] shrink-0 snap-start md:w-auto">
            <Link href={`/products/${product.slug}`} className="group flex h-full flex-col overflow-hidden rounded-3xl bg-card shadow-[0_1px_0_var(--border)]">
              <span className="relative block aspect-[4/3] overflow-hidden">
                <ProductVisual product={product} className="transition-transform duration-300 group-hover:scale-[1.03]" />
                <span className="absolute top-2 left-2 rounded-full bg-card/90 px-2.5 py-0.5 text-[12px] font-bold text-primary-hover">{REASON_LABEL[reason]}</span>
              </span>
              <span className="flex flex-1 flex-col gap-1 px-3 pt-2 pb-3">
                <span className="font-serif text-[15px] leading-snug">{product.name}</span>
                <strong className="mt-auto text-[15px]">{formatTWD(product.price)}</strong>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
