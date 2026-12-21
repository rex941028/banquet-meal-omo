import Link from 'next/link';
import type { Metadata } from 'next';
import { getRepo } from '@/lib/data';
import { cn } from '@/lib/utils';
import { summarize } from '@/lib/reviews/rules';
import { Breadcrumbs } from '@/components/common/breadcrumbs';
import { RatingSummaryLine, ReviewItem } from '@/components/features/reviews/review-list';
import { BrandPhoto } from '@/components/common/brand-photo';

export const metadata: Metadata = { title: '顧客評價' };

/**
 * 21.3 share board: what members who picked up their order said, every dish
 * together or one dish (?product=slug), optionally by stars (?stars=5).
 * Only visible reviews; hidden ones never show or count.
 */
export default async function ReviewsBoard({ searchParams }: { searchParams: Promise<{ product?: string; stars?: string }> }) {
  const params = await searchParams;
  const repo = getRepo();
  const product = params.product && /^[a-z0-9-]+$/.test(params.product) ? await repo.getProduct(params.product) : null;
  const all = await repo.listReviews(product ? { productId: product.id } : { limit: 100 });
  const stars = params.stars && /^[1-5]$/.test(params.stars) ? Number(params.stars) : null;
  const shown = stars ? all.filter((r) => r.rating === stars) : all;
  const summary = summarize(all);
  const base = product ? `/reviews?product=${product.slug}` : '/reviews';
  const href = (n: number | null) => (n ? `${base}${product ? '&' : '?'}stars=${n}` : base);
  const chip = (active: boolean) =>
    cn('inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-full border px-4 text-sm', active ? 'border-primary bg-primary-soft font-bold text-primary-hover' : 'border-border bg-card text-foreground');

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <Breadcrumbs trail={product ? [{ label: '顧客評價', href: '/reviews' }, { label: product.name }] : [{ label: '顧客評價' }]} />
      <div>
        <h1 className="text-[28px] leading-tight">{product ? `${product.name}的評價` : '吃過的人怎麼說'}</h1>
        <p className="text-[15px] text-muted">都是在門市取過貨的會員留下的評價。</p>
      </div>
      {product ? null : <BrandPhoto photo="familyMeal" fill className="aspect-[2/1]" sizes="(min-width: 768px) 672px, 100vw" />}
      <RatingSummaryLine summary={summary} />
      {summary.count ? (
        <nav aria-label="依星等篩選" className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1">
          <Link href={href(null)} className={chip(!stars)} aria-current={!stars ? 'page' : undefined}>
            全部
          </Link>
          {([5, 4, 3, 2, 1] as const).map((n) => (
            <Link key={n} href={href(n)} className={chip(stars === n)} aria-current={stars === n ? 'page' : undefined}>
              {n} 星（{summary.byStars[n]}）
            </Link>
          ))}
        </nav>
      ) : null}
      {shown.length ? (
        <ul className="flex flex-col gap-2.5" aria-label="評價">
          {shown.map((r) => (
            <ReviewItem key={r.id} review={r} showProduct={!product} />
          ))}
        </ul>
      ) : (
        <div className="flex flex-col items-center gap-2 rounded-3xl border border-border bg-card px-4 py-10 text-center">
          <p className="font-bold">{stars ? `還沒有 ${stars} 星的評價` : '還沒有評價'}</p>
          <p className="text-sm text-muted">取貨後，在會員中心的訂單頁就能為吃過的菜留下評價。</p>
          <Link href={product ? `/products/${product.slug}` : '/products'} className="text-sm font-bold">
            {product ? '回到商品頁' : '看菜單'}
          </Link>
        </div>
      )}
    </div>
  );
}
