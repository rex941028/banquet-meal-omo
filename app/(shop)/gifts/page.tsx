import Link from 'next/link';
import type { Metadata } from 'next';
import { getRepo } from '@/lib/data';
import { formatTWD } from '@/lib/utils';
import { giftOrderable } from '@/lib/gifts/rules';
import { ProductVisual } from '@/components/common/product-visual';
import { EmptyState } from '@/components/common/empty-state';

export const metadata: Metadata = { title: '婚宴謝禮禮盒' };

/** US-07.1: gift boxes for newlyweds, with contents, price and minimum quantity. */
export default async function GiftsPage() {
  const boxes = await getRepo().listGiftBoxes();
  if (boxes.length === 0) return <EmptyState title="目前沒有可大量訂購的禮盒" body="想準備婚宴謝禮，歡迎直接聯絡會館。" actionHref="/products" actionLabel="看看其他商品" />;
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-bold">婚宴謝禮禮盒</h1>
        <p className="text-sm text-muted">常溫保存、方便發送。大量訂購先送出需求，會館確認後再轉帳。</p>
      </div>
      <ul className="grid gap-3 md:grid-cols-3">
        {boxes.map((b) => {
          const problem = giftOrderable(b.product);
          return (
            <li key={b.product.id}>
              <Link href={`/gifts/${b.product.slug}`} className="flex flex-col overflow-hidden rounded-3xl border border-border bg-card text-foreground hover:border-primary-line">
                <div className="aspect-[4/3]">
                  <ProductVisual product={b.product} />
                </div>
                <div className="flex flex-col gap-0.5 p-4">
                  <strong>{b.product.name}</strong>
                  <span className="text-sm">
                    {formatTWD(b.product.price)} / 盒・{b.product.servings}
                  </span>
                  <span className="text-[13px] text-muted">{problem ? problem.message : `${b.minOrderQty} 盒起訂・需 ${b.leadDays} 天備貨`}</span>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
