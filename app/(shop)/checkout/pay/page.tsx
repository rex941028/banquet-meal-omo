import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { getRepo } from '@/lib/data';
import { getSession } from '@/lib/auth/session';
import { formatDateTime, formatTWD } from '@/lib/utils';
import { Card } from '@/components/ui/card';
import { buttonClass } from '@/components/ui/button';
import { CheckoutStepper } from '@/components/common/checkout-stepper';

export const metadata: Metadata = { title: '轉帳資訊' };

/** Spec 11.5 / 31.2: transfer instructions with the hold deadline. Staff confirm the transfer in the back office. */
export default async function PayPage({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  const { order: id } = await searchParams;
  const member = await getSession();
  if (!member) redirect('/login?next=/account');
  const order = id ? await getRepo().getOrder(id) : null;
  if (!order || order.memberId !== member.id) notFound();
  if (order.status !== 'pending_payment') redirect(`/checkout/result?order=${order.id}`);

  return (
    <>
    <CheckoutStepper current={3} />
    <Card className="items-center gap-4 py-8 text-center">
      <h1 className="font-serif text-2xl font-bold">訂單已建立，請轉帳</h1>
      <p className="text-muted">
        訂單 {order.number}・商品保留到
        <br />
        {order.expiresAt ? formatDateTime(order.expiresAt) : ''}
      </p>
      <strong className="text-3xl">{formatTWD(order.total)}</strong>
      <dl className="grid w-full max-w-sm grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-xl border border-border bg-subtle px-4 py-3 text-left text-[15px]">
        <dt className="text-muted">銀行</dt>
        <dd>[會館往來銀行]</dd>
        <dt className="text-muted">帳號</dt>
        <dd>[會館匯款帳號]</dd>
        <dt className="text-muted">轉帳備註</dt>
        <dd className="font-mono">{order.number}</dd>
      </dl>
      <p className="max-w-sm text-sm text-muted">門市核對入帳後，會員中心會出現取貨 QR。逾時未轉帳，訂單會自動取消並退回折抵的點數。</p>
      <Link href={`/account/orders/${order.id}`} className={buttonClass('primary', 'md', 'w-full max-w-sm')}>
        查看訂單
      </Link>
    </Card>
    </>
  );
}
