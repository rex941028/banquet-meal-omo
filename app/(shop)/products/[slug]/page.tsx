import Link from 'next/link';
import { closesIn } from '@/lib/preorders/rules';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getRepo } from '@/lib/data';
import { readCart } from '@/lib/cart/cookie';
import { formatTWD } from '@/lib/utils';
import { withdrawalNotice } from '@/lib/refunds/rules';
import { DIET_TYPE_LABEL, additivesText } from '@/lib/products/label';
import { ProductVisual } from '@/components/common/product-visual';
import { StickyActionBar } from '@/components/common/sticky-action-bar';
import { AddToCart } from '@/components/features/catalog/add-to-cart';
import { Card, CardTitle } from '@/components/ui/card';
import { Breadcrumbs } from '@/components/common/breadcrumbs';
import { StockBadge } from '@/components/features/catalog/stock-badge';
import { FavoriteButton } from '@/components/features/catalog/favorite-button';
import { favoriteIdsForSession } from '@/lib/favorites/server';
import { RestockButton } from '@/components/features/catalog/restock-button';
import { getSession } from '@/lib/auth/session';
import { RelatedProducts } from '@/components/features/catalog/related-products';
import { ProductReviews } from '@/components/features/reviews/product-reviews';
import { relatedProducts } from '@/lib/recommend/related';
import { coPurchasesFor } from '@/lib/recommend/source';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await getRepo().getProduct((await params).slug);
  return p ? { title: p.name, description: p.description } : {};
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  const [product, cart, menu, favoriteIds] = await Promise.all([getRepo().getProduct(slug), readCart(), getRepo().listProducts(), favoriteIdsForSession()]);
  if (!product || !product.isActive) notFound();
  const soldOut = product.available <= 0;
  const member = soldOut ? await getSession() : null;
  const [coPurchases, reviews, restockRequested] = await Promise.all([
    coPurchasesFor(product.id),
    getRepo().listReviews({ productId: product.id }),
    member ? getRepo().hasRestockRequest(member.id, product.id) : Promise.resolve(false),
  ]);
  const related = relatedProducts(product, menu, coPurchases);
  const inCart = cart.find((l) => l.slug === slug)?.qty ?? 0;
  const atMax = inCart >= product.available;

  return (
    <>
    <Breadcrumbs trail={[{ label: '菜單', href: '/products' }, { label: product.category, href: `/products?cat=${encodeURIComponent(product.category)}` }, { label: product.name }]} />
    <article className="flex flex-1 flex-col gap-4 md:grid md:grid-cols-2 md:items-start md:gap-8">
      <div className="-mx-5 aspect-[4/3] overflow-hidden md:sticky md:top-20 md:mx-0 md:rounded-[32px]">
        <ProductVisual product={product} large />
      </div>
      <div className="flex flex-1 flex-col gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-start justify-between gap-3">
            <h1 className="text-[30px] leading-tight">{product.name}</h1>
            <FavoriteButton productId={product.id} slug={product.slug} name={product.name} favorited={favoriteIds.has(product.id)} back={`/products/${product.slug}`} withLabel className="shrink-0 pt-1" />
          </div>
          <p className="whitespace-pre-line text-[15px] text-muted">{product.description}</p>
          <p className="mt-1 flex items-baseline gap-2.5">
            <strong className="text-2xl text-primary-hover">{formatTWD(product.price)}</strong>
            <span className="text-sm text-muted">{product.servings}</span>
            <StockBadge available={product.available} />
          </p>
        </div>

        {product.preorder ? (
          <Card aria-label="預購">
            <CardTitle>{product.preorder.title}</CardTitle>
            <p className="text-[15px]">
              {closesIn(product.preorder.closesAt, new Date())}・{product.preorder.remaining > 0 ? `預購剩 ${product.preorder.remaining} 份` : '預購已額滿'}
            </p>
            <Link href={`/preorder/${product.preorder.campaignId}`} className="font-bold">
              {product.preorder.remaining > 0 ? '選取貨日預購' : '看預購檔期'}
            </Link>
          </Card>
        ) : null}

        {product.bundleItems ? (
          <Card aria-label="組合內容">
            <CardTitle>組合內容</CardTitle>
            <ul className="flex flex-col gap-1.5 text-[15px]">
              {product.bundleItems.map((b) => (
                <li key={b.slug} className="flex justify-between gap-2">
                  <Link href={`/products/${b.slug}`}>{b.name}</Link>
                  <span>× {b.qty}</span>
                </li>
              ))}
            </ul>
            <p className="text-[13px] text-muted">
              {product.available > 0 ? `組成商品都有貨，目前可訂 ${product.available} 組。` : '有組成商品已售完，這個組合暫時不能訂。'}
            </p>
          </Card>
        ) : null}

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
          <dl className="grid grid-cols-[84px_minmax(0,1fr)] gap-x-3 gap-y-2 text-[15px] [overflow-wrap:anywhere]">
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
            <dd>{product.shelfLifeDays} 天，日期見包裝</dd>
            <dt className="text-muted">葷素</dt>
            <dd>{product.dietType ? DIET_TYPE_LABEL[product.dietType] : ''}</dd>
            <dt className="text-muted">食品添加物</dt>
            <dd>{additivesText(product.additives)}</dd>
            <dt className="text-muted">原料原產地</dt>
            <dd>{product.ingredientOrigin}</dd>
            <dt className="text-muted">製造地</dt>
            <dd>{product.madeIn}</dd>
            <dt className="text-muted">廠商名稱</dt>
            <dd>{product.makerName}</dd>
            <dt className="text-muted">廠商電話</dt>
            <dd>{product.makerPhone}</dd>
            <dt className="text-muted">廠商地址</dt>
            <dd>{product.makerAddress}</dd>
            <dt className="text-muted">產品責任險</dt>
            <dd>{product.liabilityInsuranceNo}</dd>
            <dt className="text-muted">登錄字號</dt>
            <dd>{product.foodBusinessRegNo}</dd>
            <dt className="text-muted">退貨</dt>
            <dd>{withdrawalNotice(product.storageType)}</dd>
            {product.nutrition ? (
              <>
                <dt className="text-muted">營養標示</dt>
                <dd>{product.nutrition}</dd>
              </>
            ) : null}
          </dl>
        </Card>

        <StickyActionBar>
          {inCart > 0 ? <p className="text-sm text-muted">購物車已有 {inCart} 份{atMax ? '，已達目前庫存' : ''}</p> : null}
          {soldOut ? (
            <RestockButton productId={product.id} slug={product.slug} name={product.name} requested={restockRequested} />
          ) : (
            <AddToCart slug={product.slug} name={product.name} label={`加入購物車・${formatTWD(product.price)}`} disabled={atMax} />
          )}
        </StickyActionBar>
      </div>
    </article>
    <ProductReviews slug={product.slug} reviews={reviews} />
    <RelatedProducts items={related} />
    </>
  );
}
