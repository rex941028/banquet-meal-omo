import type { Metadata } from 'next';
import { getRepo } from '@/lib/data';
import { getSession } from '@/lib/auth/session';
import { readCart } from '@/lib/cart/cookie';
import { isDemo } from '@/lib/env';
import { maskPhone } from '@/lib/utils';
import { Card, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/common/empty-state';
import { IconCheck } from '@/components/common/icons';
import { OtpForm } from '@/components/features/account/otp-form';
import { CheckoutStepper } from '@/components/common/checkout-stepper';
import { Breadcrumbs } from '@/components/common/breadcrumbs';
import { CheckoutForm, type CheckoutLine } from '@/components/features/checkout/checkout-form';

export const metadata: Metadata = { title: '結帳' };

export default async function CheckoutPage() {
  const [member, cart, products] = await Promise.all([getSession(), readCart(), getRepo().listProducts()]);
  const lines: CheckoutLine[] = cart.flatMap((l) => {
    const p = products.find((x) => x.slug === l.slug);
    return p ? [{ slug: p.slug, name: p.name, qty: l.qty, unitPrice: p.price, available: p.available }] : [];
  });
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
      <CheckoutForm lines={lines} signedIn={Boolean(member)} points={member?.points ?? 0} />
    </>
  );
}
