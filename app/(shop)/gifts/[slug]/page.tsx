import Link from 'next/link';
import type { Metadata } from 'next';
import { getRepo } from '@/lib/data';
import { formatTWD } from '@/lib/utils';
import { GIFT_MAX_DAYS_AHEAD, giftOrderable, taipeiDate } from '@/lib/gifts/rules';
import { ProductVisual } from '@/components/common/product-visual';
import { EmptyState } from '@/components/common/empty-state';
import { Breadcrumbs } from '@/components/common/breadcrumbs';
import { Card, CardTitle } from '@/components/ui/card';
import { Notice } from '@/components/ui/notice';
import { GiftRequestForm } from '@/components/features/gifts/gift-request-form';

export const metadata: Metadata = { title: '禮盒訂購' };

/** US-07.1–07.3: one gift box: contents, label, price, minimum quantity and the request form. */
export default async function GiftPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const box = await getRepo().getGiftBox(slug);
  if (!box || !box.product.isActive) {
    return <EmptyState title="這款禮盒目前不能訂購" body="可能已經停售或連結不正確。" actionHref="/gifts" actionLabel="看其他禮盒" />;
  }
  const p = box.product;
  const problem = giftOrderable(p);
  const now = new Date();

  return (
    <div className="flex flex-col gap-4">
      <Breadcrumbs trail={[{ label: '婚宴謝禮禮盒', href: '/gifts' }, { label: p.name }]} />
      <article className="flex flex-col gap-4 md:grid md:grid-cols-2 md:items-start md:gap-8">
        <div className="-mx-5 aspect-[4/3] overflow-hidden md:mx-0 md:rounded-[32px]">
          <ProductVisual product={p} large />
        </div>
        <div className="flex flex-col gap-4">
          <div>
            <h1 className="text-[26px] leading-tight">{p.name}</h1>
            <p className="mt-1">
              <strong className="text-xl text-primary-hover">{formatTWD(p.price)}</strong> / 盒・{p.servings}・{box.minOrderQty} 盒起訂
            </p>
          </div>
          <Card className="gap-1.5">
            <CardTitle className="mb-0">內容與標示</CardTitle>
            <dl className="grid grid-cols-[6rem_1fr] gap-y-1 text-[15px]">
              <dt className="text-muted">內容物</dt>
              <dd>{p.ingredients.length ? p.ingredients.join('、') : '尚未提供'}</dd>
              <dt className="text-muted">過敏原</dt>
              <dd>{p.allergens.length ? p.allergens.join('、') : '尚未提供'}</dd>
              <dt className="text-muted">淨重</dt>
              <dd>{p.netWeightG ? `${p.netWeightG} 公克` : '尚未提供'}</dd>
              <dt className="text-muted">保存</dt>
              <dd>
                {p.storage || '尚未提供'}
                {p.shelfLifeDays ? `・${p.shelfLifeDays} 天` : ''}
              </dd>
            </dl>
          </Card>
          {problem ? (
            <Notice tone="warning" title="暫不開放線上訂購">
              {problem.message}。<Link href="/faq">聯絡會館</Link>
            </Notice>
          ) : (
            <GiftRequestForm
              slug={p.slug}
              unitPrice={p.price}
              minOrderQty={box.minOrderQty}
              supply={box.supply}
              earliest={taipeiDate(now, box.leadDays)}
              latest={taipeiDate(now, GIFT_MAX_DAYS_AHEAD)}
            />
          )}
        </div>
      </article>
    </div>
  );
}
