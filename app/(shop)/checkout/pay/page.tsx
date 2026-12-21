import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { getRepo } from '@/lib/data';
import { getSession } from '@/lib/auth/session';
import { formatDateTime, formatTWD } from '@/lib/utils';
import { Card } from '@/components/ui/card';
import { buttonClass } from '@/components/ui/button';
import { CheckoutStepper } from '@/components/common/checkout-stepper';
import { CopyButton } from '@/components/features/checkout/copy-button';
import { HoldCountdown } from '@/components/features/checkout/hold-countdown';
import { digitsOnly } from '@/lib/orders/countdown';
import { transferAccount } from '@/lib/payments/transfer-account';

export const metadata: Metadata = { title: '轉帳資訊' };

/** Spec 11.5 / 31.2: transfer instructions with the hold deadline. Staff confirm the transfer in the back office. */
export default async function PayPage({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  const { order: id } = await searchParams;
  const member = await getSession();
  if (!member) redirect('/login?next=/account');
  const order = id ? await getRepo().getOrder(id) : null;
  if (!order || order.memberId !== member.id) notFound();
  if (order.status !== 'pending_payment') redirect(`/checkout/result?order=${order.id}`);
  const bank = transferAccount();

  return (
    <>
    <CheckoutStepper current={3} />
    <Card className="items-center gap-4 py-8 text-center">
      <h1 className="font-serif text-2xl font-bold">訂單已建立，請轉帳</h1>
      <p className="text-muted">訂單 {order.number}</p>
      {order.expiresAt ? <HoldCountdown expiresAt={order.expiresAt} deadlineText={formatDateTime(order.expiresAt)} /> : null}
      <dl className="grid w-full max-w-sm grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-subtle px-4 py-3 text-left text-[15px]">
        <dt className="text-muted">銀行</dt>
        <dd className="col-span-2">{bank.bank}</dd>
        <dt className="text-muted">帳號</dt>
        <dd className="break-all tabular-nums">{bank.account}</dd>
        <dd>{bank.configured ? <CopyButton value={digitsOnly(bank.account)} label="帳號" /> : null}</dd>
        <dt className="text-muted">金額</dt>
        <dd className="text-xl font-bold">{formatTWD(order.total)}</dd>
        <dd>
          <CopyButton value={String(order.total)} label="金額" />
        </dd>
        <dt className="text-muted">轉帳備註</dt>
        <dd className="font-mono text-sm whitespace-nowrap">{order.number}</dd>
        <dd>
          <CopyButton value={order.number} label="轉帳備註" />
        </dd>
      </dl>
      <p className="max-w-sm text-sm text-muted">門市核對入帳後，會員中心會出現取貨 QR。逾時未轉帳，訂單會自動取消並退回折抵的點數。</p>
      <Link href={`/account/orders/${order.id}`} className={buttonClass('primary', 'md', 'w-full max-w-sm')}>
        查看訂單
      </Link>
    </Card>
    </>
  );
}
