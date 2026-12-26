import { randomUUID } from 'node:crypto';
import type { Metadata } from 'next';
import { getRepo } from '@/lib/data';
import { getSession } from '@/lib/auth/session';
import { readCart } from '@/lib/cart/cookie';
import { isDemo } from '@/lib/env';
import { maskPhone } from '@/lib/utils';
import { PICKUP_DAYS } from '@/lib/orders/pickup-deadline';
import { REFUND_DAYS } from '@/lib/refunds/rules';
import { resolveStoreLocationId } from '@/lib/locations/resolve';
import { formatSlot, slotState } from '@/lib/orders/pickup-slots';
import { Card, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/common/empty-state';
import { IconCheck } from '@/components/common/icons';
import { OtpForm } from '@/components/features/account/otp-form';
import { CheckoutStepper } from '@/components/common/checkout-stepper';
import { Breadcrumbs } from '@/components/common/breadcrumbs';
import { CheckoutForm, type CheckoutLine } from '@/components/features/checkout/checkout-form';
import { promotionActive } from '@/lib/promotions/rules';

export const metadata: Metadata = { title: '結帳' };

export default async function CheckoutPage() {
  const repo = getRepo();
  const [member, cart, products, slots, promotions] = await Promise.all([
    getSession(),
    readCart(),
    repo.listProducts(),
    repo.listPickupSlots(resolveStoreLocationId()),
    repo.listPromotions(),
  ]);
  const offers = await repo.listAddonOffers();
  const coupons = member ? await repo.listMemberCoupons(member.id) : [];
  const tier = member ? await repo.getMemberTier(member.id) : null;
  const now = new Date();
  const slotOptions = slots.map((s) => ({ id: s.id, label: formatSlot(s), full: slotState(s, now) !== 'open', left: Math.max(s.capacity - s.booked, 0) }));
  const lines: CheckoutLine[] = cart.flatMap((l) => {
    const p = products.find((x) => x.slug === l.slug);
    return p ? [{ id: p.id, slug: p.slug, name: p.name, qty: l.qty, unitPrice: p.price, available: p.available, category: p.category, bundleItems: p.bundleItems }] : [];
  });
  const inCart = products.filter((p) => cart.some((l) => l.slug === p.slug));
  // The form works out the promotion, because an add-on picked there can use up the gift.
  const running = promotions.filter((p) => promotionActive(p, now));
  const gifts = products.filter((p) => running.some((r) => r.giftProductId === p.id)).map(({ id, name, price, available }) => ({ id, name, price, available }));
  const hasFrozen = inCart.some((p) => p.storageType === 'frozen');
  const hasOther = inCart.some((p) => p.storageType !== 'frozen');
  if (lines.length === 0) return <EmptyState title="購物車是空的" body="先挑選商品再結帳。" actionHref="/" actionLabel="回到首頁" />;

  return (
    <>
      <Breadcrumbs trail={[{ label: '購物車', href: '/cart' }, { label: '結帳' }]} />
      <CheckoutStepper current={2} />
      <h1 className="text-xl font-bold">結帳</h1>
      <Card>
        <CardTitle>1. 手機驗證</CardTitle>
        {member ? (
          <p className="flex items-center gap-2.5">
            <IconCheck size={22} className="text-success" />
            已驗證 {maskPhone(member.phone)}・會員點數 {member.points} 點
          </p>
        ) : (
          <OtpForm demo={isDemo()} />
        )}
      </Card>
      <Card className="gap-1.5" aria-labelledby="pickup-terms">
        <CardTitle id="pickup-terms">取貨與退貨須知</CardTitle>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-[15px]">
          <li>確認入帳後，請在第 {PICKUP_DAYS} 天結束前到門市取貨，期限前一天會提醒你。</li>
          {hasFrozen ? (
            <li>
              冷凍食品屬易腐敗商品，依消保法第 19 條合理例外，<strong>不適用 7 天鑑賞期</strong>；商品有瑕疵仍可退換。逾期未取的冷凍食品會依食安規定報廢，不退款。
            </li>
          ) : null}
          {hasOther ? <li>常溫禮盒與小物享 7 天鑑賞期；退貨或逾期未取時，會在 {REFUND_DAYS} 天內退款到你的轉帳帳戶。</li> : null}
        </ul>
      </Card>
      <CheckoutForm requestKey={randomUUID()} lines={lines} signedIn={Boolean(member)} points={member?.points ?? 0} multiplierPct={tier?.multiplierPct ?? 100} slots={slotOptions} coupons={coupons.filter((c) => c.status === 'available')}
        promotions={running}
        gifts={gifts}
        openedAt={now.toISOString()}
        addons={offers.map((o) => ({ ...o, available: Math.max((products.find((p) => p.id === o.productId)?.available ?? 0) - (cart.find((l) => l.slug === o.slug)?.qty ?? 0), 0) }))}
      />
    </>
  );
}
