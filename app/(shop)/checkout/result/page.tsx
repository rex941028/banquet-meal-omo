import Link from 'next/link';
import { passHref } from '@/lib/wallet/wallet';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { getRepo } from '@/lib/data';
import { getSession } from '@/lib/auth/session';
import { formatDateTime, formatTWD, maskPhone } from '@/lib/utils';
import { Card } from '@/components/ui/card';
import { buttonClass } from '@/components/ui/button';
import { IconCheck, IconClock, IconX } from '@/components/common/icons';
import { CheckoutStepper } from '@/components/common/checkout-stepper';

export const metadata: Metadata = { title: '訂單狀態' };

function Badge({ tone, children }: { tone: 'ok' | 'wait' | 'fail'; children: React.ReactNode }) {
  const cls = { ok: 'bg-success-soft text-success', wait: 'bg-warning-soft text-warning', fail: 'bg-primary-soft text-primary' }[tone];
  return <div className={`flex size-[72px] items-center justify-center rounded-full ${cls}`}>{children}</div>;
}

/** Shows the order as stored. Payment status changes only when staff confirm the transfer (rule 4). */
export default async function ResultPage({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  const { order: id } = await searchParams;
  const member = await getSession();
  if (!member) redirect('/login?next=/account');
  const order = id ? await getRepo().getOrder(id) : null;
  if (!order || order.memberId !== member.id) notFound();

  if (order.status === 'pending_payment') {
    return (
      <>
      <CheckoutStepper current={3} />
      <div className="flex flex-1 flex-col items-center gap-4 pt-8 text-center">
        <Badge tone="wait">
          <IconClock size={36} />
        </Badge>
        <h1 className="font-serif text-2xl font-bold">等待轉帳確認</h1>
        <p className="text-muted">
          門市核對入帳後會自動更新。
          <br />
          商品已為你保留到 {order.expiresAt ? formatDateTime(order.expiresAt) : ''}。
        </p>
        <Link href={`/checkout/pay?order=${order.id}`} className={buttonClass('primary', 'md', 'w-full max-w-sm')}>
          查看轉帳資訊
        </Link>
      </div>
      </>
    );
  }
  if (order.status === 'cancelled') {
    return (
      <div className="flex flex-1 flex-col items-center gap-4 pt-8 text-center">
        <Badge tone="fail">
          <IconX size={36} />
        </Badge>
        <h1 className="font-serif text-2xl font-bold">訂單已取消</h1>
        <p className="text-muted">超過轉帳期限，保留的商品已釋放{order.pointsUsed ? '，折抵的點數已退回' : ''}。</p>
        <Link href="/cart" className={buttonClass('primary', 'md', 'w-full max-w-sm')}>
          回到購物車
        </Link>
      </div>
    );
  }

  // 21.1: what this order actually earned, at the member's tier when the transfer was confirmed.
  const earned = (await getRepo().listPointEntries(member.id))
    .filter((e) => e.orderId === order.id && e.kind === 'earn')
    .reduce((sum, e) => sum + e.delta, 0);

  return (
    <>
    <CheckoutStepper current={4} />
    <div className="flex flex-1 flex-col items-center gap-4 pt-8 text-center">
      <Badge tone="ok">
        <IconCheck size={36} />
      </Badge>
      <h1 className="font-serif text-2xl font-bold">已確認入帳</h1>
      <p className="text-muted">
        訂單編號 {order.number}
        <br />
        訂單確認通知已傳送到 {maskPhone(member.phone)}
      </p>
      <Card className="w-full max-w-md gap-2 text-left">
        <div className="flex justify-between">
          <span className="text-muted">實付金額</span>
          <strong>{formatTWD(order.total)}</strong>
        </div>
        <div className="flex justify-between">
          <span className="text-muted">本次獲得</span>
          <strong>{earned} 點</strong>
        </div>
        <div className="flex justify-between">
          <span className="text-muted">取貨方式</span>
          <strong>會館門市自取</strong>
        </div>
      </Card>
      <div className="flex w-full max-w-md flex-col gap-2">
        <Link href={passHref(order.id)} className={buttonClass('primary', 'md', 'w-full')}>
          查看取貨 QR
        </Link>
        <Link href="/" className={buttonClass('secondary', 'md', 'w-full')}>
          繼續逛逛
        </Link>
      </div>
    </div>
    </>
  );
}
