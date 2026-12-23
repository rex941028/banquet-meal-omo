import Link from 'next/link';
import type { Metadata } from 'next';
import { getRepo } from '@/lib/data';
import { readCart } from '@/lib/cart/cookie';
import { formatTWD } from '@/lib/utils';
import { setCartQty } from '@/app/actions/cart';
import { EmptyState } from '@/components/common/empty-state';
import { StickyActionBar } from '@/components/common/sticky-action-bar';
import { SubmitButton } from '@/components/common/submit-button';
import { IconMinus, IconPlus, IconSnow, IconTrash } from '@/components/common/icons';
import { ProductVisual } from '@/components/common/product-visual';
import { buttonClass } from '@/components/ui/button';
import { CheckoutStepper } from '@/components/common/checkout-stepper';
import { Breadcrumbs } from '@/components/common/breadcrumbs';
import { PromotionNotice } from '@/components/features/cart/promotion-notice';
import { cartPromotion } from '@/lib/promotions/cart';
import { cookies } from 'next/headers';
import { parseReorderNotice, REORDER_COOKIE } from '@/lib/orders/reorder';
import { ReorderNotice } from '@/components/features/cart/reorder-notice';

export const metadata: Metadata = { title: '購物車' };

function QtyForm({ slug, qty, label, children, disabled }: { slug: string; qty: number; label: string; children: React.ReactNode; disabled?: boolean }) {
  return (
    <form action={setCartQty}>
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="qty" value={qty} />
      <SubmitButton variant="secondary" size="icon" ariaLabel={label} disabled={disabled} className="size-10">
        {children}
      </SubmitButton>
    </form>
  );
}

export default async function CartPage({ searchParams }: { searchParams: Promise<{ reorder?: string }> }) {
  const [cart, products, promotions, params, jar] = await Promise.all([
    readCart(),
    getRepo().listProducts(),
    getRepo().listPromotions(),
    searchParams,
    cookies(),
  ]);
  // US-12.5: only right after "再買一次" (the action redirects here with ?reorder=1).
  const reorder = params.reorder ? parseReorderNotice(jar.get(REORDER_COOKIE)?.value) : null;
  const lines = cart.flatMap((l) => {
    const p = products.find((x) => x.slug === l.slug);
    return p ? [{ product: p, qty: l.qty }] : [];
  });
  if (lines.length === 0) {
    return (
      <>
        {reorder ? <ReorderNotice notice={reorder} /> : null}
        <EmptyState title="購物車是空的" body="回到商品列表，把喜歡的菜帶回家。" actionHref="/products" actionLabel="看菜單" />
      </>
    );
  }
  const subtotal = lines.reduce((s, l) => s + l.product.price * l.qty, 0);
  const promo = cartPromotion(promotions, lines, products, new Date());

  return (
    <>
      <Breadcrumbs trail={[{ label: '購物車' }]} />
      <CheckoutStepper current={1} />
      <h1 className="text-xl font-bold">購物車</h1>
      {reorder ? <ReorderNotice notice={reorder} /> : null}
      <ul className="flex flex-col gap-3">
        {lines.map(({ product, qty }) => {
          const over = qty > product.available;
          const atMax = qty >= product.available;
          return (
            <li key={product.slug} className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-3">
              <div className="flex items-center gap-3">
                <div className="size-16 shrink-0 overflow-hidden rounded-[10px]" aria-hidden="true">
                  <ProductVisual product={product} className="[&>span:first-child]:text-sm [&>span:last-child]:hidden" />
                </div>
                <div className="min-w-0 flex-1">
                  <Link href={`/products/${product.slug}`} className="font-bold text-foreground">
                    {product.name}
                  </Link>
                  <p className="text-sm text-muted">
                    {formatTWD(product.price)} / {product.servings}
                  </p>
                </div>
                <QtyForm slug={product.slug} qty={0} label={`移除 ${product.name}`}>
                  <IconTrash size={20} />
                </QtyForm>
              </div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <QtyForm slug={product.slug} qty={qty - 1} label={`減少 ${product.name}`}>
                    <IconMinus size={18} />
                  </QtyForm>
                  <span className="min-w-6 text-center font-bold" aria-label={`${product.name} 數量`}>
                    {qty}
                  </span>
                  <QtyForm slug={product.slug} qty={qty + 1} label={`增加 ${product.name}`} disabled={atMax}>
                    <IconPlus size={18} />
                  </QtyForm>
                </div>
                <strong>{formatTWD(product.price * qty)}</strong>
              </div>
              {over || atMax ? (
                <p role="alert" className="text-sm text-primary-hover">
                  庫存不足，目前剩 {product.available} 份{over ? '，請減少數量' : ''}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
      <PromotionNotice applied={promo.applied} hint={promo.hint} giftShort={promo.giftShort} />
      <p className="flex items-start gap-2 text-sm text-muted">
        <IconSnow size={18} className="mt-0.5 shrink-0" />
        商品在會館門市冷凍櫃保存，確認轉帳後到門市自取。
      </p>
      <StickyActionBar>
        <div className="flex justify-between text-[15px]">
          <span>小計</span>
          <span>{formatTWD(subtotal)}</span>
        </div>
        {promo.applied?.discount ? (
          <div className="flex justify-between text-[15px] text-primary-hover">
            <span>活動折抵</span>
            <span>−{formatTWD(promo.applied.discount)}</span>
          </div>
        ) : null}
        <Link href="/checkout" data-tour="cart-checkout" className={buttonClass('primary', 'md', 'w-full')}>
          前往結帳
        </Link>
      </StickyActionBar>
    </>
  );
}
