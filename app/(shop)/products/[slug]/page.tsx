import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getRepo } from '@/lib/data';
import { readCart } from '@/lib/cart/cookie';
import { formatTWD } from '@/lib/utils';
import { ProductVisual } from '@/components/common/product-visual';
import { StickyActionBar } from '@/components/common/sticky-action-bar';
import { AddToCart } from '@/components/features/catalog/add-to-cart';
import { stockText } from '@/components/features/catalog/product-card';
import { ReviewList } from '@/components/features/reviews/review-list';
import { Card, CardTitle } from '@/components/ui/card';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await getRepo().getProduct((await params).slug);
  return p ? { title: p.name, description: p.description } : {};
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  const repo = getRepo();
  const [product, allProducts, cart] = await Promise.all([repo.getProduct(slug), repo.listProducts(), readCart()]);
  if (!product || !product.isActive) notFound();

  const [reviews, latestLotNo] = await Promise.all([
    repo.listProductReviews(product.id),
    repo.getLatestLotNoForProduct(product.id),
  ]);
  const reviewCount = reviews.length;
  const avgRating = reviewCount > 0 ? Math.round((reviews.reduce((s, r) => s + r.rating, 0) / reviewCount) * 10) / 10 : 0;

  // Related recommendations: prefer same category first, then other active dishes (navigation-only cards).
  const others = allProducts.filter((p) => p.slug !== product.slug && p.available > 0);
  const related = [
    ...others.filter((p) => p.category === product.category),
    ...others.filter((p) => p.category !== product.category),
  ].slice(0, 3);

  const inCart = cart.find((l) => l.slug === slug)?.qty ?? 0;
  const atMax = inCart >= product.available;

  return (
    <div className="flex flex-1 flex-col gap-6">
      <article className="flex flex-1 flex-col gap-4 md:grid md:grid-cols-2 md:items-start md:gap-8">
        <div className="-mx-5 h-52 md:mx-0 md:h-80 md:overflow-hidden md:rounded-2xl">
          <ProductVisual product={product} large />
        </div>
        <div className="flex flex-1 flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="font-serif text-2xl font-bold">{product.name}</h1>
            <p className="text-[15px] text-muted">{product.description}</p>
            <p className="mt-1 flex flex-wrap items-baseline gap-2.5">
              <strong className="text-2xl text-primary-hover">{formatTWD(product.price)}</strong>
              <span className="text-sm text-muted">
                {product.servings}・{stockText(product.available)}
              </span>
              {reviewCount > 0 ? (
                <a href="#guest-reviews" className="inline-flex items-center gap-1 text-sm font-medium text-foreground hover:text-primary">
                  <span className="text-accent" aria-hidden="true">★</span>
                  {avgRating.toFixed(1)}（{reviewCount} 則評價）
                </a>
              ) : null}
            </p>
          </div>

          <Card>
            <CardTitle>加熱方式</CardTitle>
            <ol className="flex flex-col gap-2">
              {product.heating.map((step, i) => (
                <li key={i} className="flex items-start gap-2.5 text-[15px]">
                  <span className="inline-flex size-[26px] shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-white">{i + 1}</span>
                  {step}
                </li>
              ))}
            </ol>
          </Card>

          <Card>
            <CardTitle>食品標示</CardTitle>
            <dl className="grid grid-cols-[84px_minmax(0,1fr)] gap-x-3 gap-y-2 text-[15px]">
              <dt className="text-muted">內容物</dt>
              <dd>{product.ingredients.join('、')}</dd>
              <dt className="text-muted">過敏原</dt>
              <dd className="flex flex-wrap gap-1.5">
                {product.allergens.map((a) => (
                  <span key={a} className="rounded-md border border-primary-line px-2 text-sm text-primary-hover">
                    {a}
                  </span>
                ))}
              </dd>
              <dt className="text-muted">淨重</dt>
              <dd>{product.netWeightG?.toLocaleString('en-US')} 公克</dd>
              <dt className="text-muted">保存方式</dt>
              <dd>{product.storage}</dd>
              <dt className="text-muted">有效期限</dt>
              <dd>冷凍 {product.shelfLifeDays} 天，日期見包裝</dd>
            </dl>
            {latestLotNo ? (
              <div className="mt-2 border-t border-border pt-2">
                <Link href={`/trace/${encodeURIComponent(latestLotNo)}`} className="text-sm font-bold text-primary hover:underline">
                  查看最新批次產銷履歷與包裝 QR（{latestLotNo}）
                </Link>
              </div>
            ) : null}
          </Card>

          <StickyActionBar>
            {inCart > 0 ? <p className="text-sm text-muted">購物車已有 {inCart} 份{atMax ? '，已達目前庫存' : ''}</p> : null}
            <AddToCart slug={product.slug} name={product.name} label={`加入購物車・${formatTWD(product.price)}`} disabled={atMax} />
          </StickyActionBar>
        </div>
      </article>

      <section id="guest-reviews" aria-label="賓客口碑評價">
        <ReviewList reviews={reviews} />
      </section>

      {related.length > 0 ? (
        <section aria-label="也許你也喜歡" className="flex flex-col gap-3">
          <h2 className="font-serif text-lg font-bold text-foreground">也許你也喜歡</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {related.map((item) => (
              <Link
                key={item.id}
                href={`/products/${item.slug}`}
                className="flex flex-col overflow-hidden rounded-[14px] border border-border bg-card transition-shadow hover:shadow-md"
              >
                <div className="h-32">
                  <ProductVisual product={item} />
                </div>
                <div className="flex flex-col gap-1 p-3">
                  <span className="font-bold text-foreground">{item.name}</span>
                  <span className="text-xs text-muted">{item.servings}・{stockText(item.available)}</span>
                  <strong className="mt-1 text-base text-primary-hover">{formatTWD(item.price)}</strong>
                </div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
