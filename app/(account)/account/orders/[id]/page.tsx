import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { formatDate, formatDateTime, formatTWD } from '@/lib/utils';
import { lastPickupDay } from '@/lib/orders/pickup-deadline';
import { REFUND_DAYS } from '@/lib/refunds/rules';
import { describeInvoice } from '@/lib/orders/invoice';
import { STATUS_LABEL, STATUS_TONE } from '@/lib/orders/status';
import { Badge } from '@/components/ui/badge';
import { Card, CardTitle } from '@/components/ui/card';
import { buttonClass } from '@/components/ui/button';
import { QrCode } from '@/components/common/qr-code';
import { OrderProgress } from '@/components/common/order-progress';
import { Breadcrumbs } from '@/components/common/breadcrumbs';
import { Notice } from '@/components/ui/notice';
import { cancelOrder } from '@/app/actions/orders';
import { cancelNotice } from '@/lib/orders/cancel-notice';
import { SITE } from '@/lib/content/site';

export const metadata: Metadata = { title: '訂單明細' };

export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ cancel?: string }>;
}) {
  const { id } = await params;
  const { cancel } = await searchParams;
  const member = await requireRole(['customer', 'staff', 'admin'], `/account/orders/${id}`);
  const order = await getRepo().getOrder(id);
  // RLS already hides other members' orders; this check keeps demo mode equally strict.
  if (!order || order.memberId !== member.id) notFound();
  const refunds = await getRepo().listRefunds({ orderId: order.id });

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <Breadcrumbs home={{ label: '會員中心', href: '/account' }} trail={[{ label: `訂單 ${order.number}` }]} />
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold">訂單 {order.number}</h1>
        <Badge tone={STATUS_TONE[order.status]}>{STATUS_LABEL[order.status]}</Badge>
      </div>

      {(() => {
        const n = cancelNotice(cancel, order.pointsUsed ?? 0);
        return n ? (
          <Notice tone={n.tone} title={n.title}>
            {n.body}
          </Notice>
        ) : null;
      })()}

      {order.status === 'pending_payment' ? (
        <Card>
          <p>等待轉帳確認，商品保留到 {order.expiresAt ? formatDateTime(order.expiresAt) : ''}。</p>
          <Link href={`/checkout/pay?order=${order.id}`} className={buttonClass('primary', 'md', 'w-full')}>
            查看轉帳資訊
          </Link>
          <details className="group">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-center rounded-full text-[15px] font-bold text-muted underline underline-offset-4">
              <span>不想買了？取消訂單</span>
            </summary>
            <form action={cancelOrder} className="mt-2 flex flex-col gap-2 rounded-2xl bg-subtle p-3.5">
              <input type="hidden" name="orderId" value={order.id} />
              <p className="text-sm">
                取消後保留的商品會釋出{order.pointsUsed ? `，折抵的 ${order.pointsUsed} 點會退回` : ''}。已經轉帳的話，請先不要取消，改聯絡 LINE 客服 {SITE.lineId}。
              </p>
              <button type="submit" className={buttonClass('secondary', 'md', 'w-full')}>
                確定取消這筆訂單
              </button>
            </form>
          </details>
        </Card>
      ) : null}

      {order.status === 'ready_for_pickup' && order.pickupToken ? (
        <Card className="items-center p-5 text-center">
          <CardTitle>取貨 QR</CardTitle>
          <QrCode value={order.pickupToken} label={`取貨 QR code，取貨碼 ${order.pickupToken}`} />
          <p className="text-[15px]">
            掃不到時，請門市輸入取貨碼 <strong className="tracking-[0.2em]">{order.pickupToken}</strong>
          </p>
          <p className="text-[13px] text-muted">{SITE.storeName}・調理包已在門市冷凍櫃為你保留</p>
          {order.pickupDueAt ? <p className="text-[15px] font-bold">請在 {formatDate(lastPickupDay(order.pickupDueAt))} 前取貨</p> : null}
        </Card>
      ) : null}

      {order.status === 'overdue' ? (
        <Card>
          <p className="font-bold">已超過取貨期限（{order.pickupDueAt ? formatDate(lastPickupDay(order.pickupDueAt)) : ''}），取貨 QR 已失效。</p>
          <p className="text-sm text-muted">
            冷凍調理包已依食安規定報廢，不退款。常溫禮盒與小物已回到門市，會在 {REFUND_DAYS} 天內退款到你的轉帳帳戶。
          </p>
        </Card>
      ) : null}

      {refunds.length > 0 ? (
        <Card className="gap-1.5">
          <CardTitle className="mb-1">退款</CardTitle>
          {refunds.map((r) => (
            <div key={r.id} className="flex justify-between gap-2 text-sm">
              <span>{r.source === 'overdue' ? '逾期未取的常溫商品' : '退貨'}</span>
              <span>
                {formatTWD(r.amount)}・{r.refundedAt ? `已於 ${formatDate(r.refundedAt)} 退款` : `${formatDate(r.dueAt)} 前退款`}
              </span>
            </div>
          ))}
        </Card>
      ) : null}

      {order.status !== 'cancelled' && order.status !== 'refunded' && order.status !== 'overdue' ? (
        <Card>
          <CardTitle>訂單進度</CardTitle>
          <OrderProgress order={order} />
          {order.status === 'picked_up' && order.pickedUpAt ? <p className="text-[13px] text-muted">取貨時間 {formatDateTime(order.pickedUpAt)}</p> : null}
        </Card>
      ) : null}

      <Card className="gap-1.5">
        <CardTitle className="mb-1">商品與金額</CardTitle>
        {order.items.map((i) => (
          <div key={i.productId} className="flex justify-between text-sm">
            <span>
              {i.name} × {i.qty}
            </span>
            <span>{formatTWD(i.unitPrice * i.qty)}</span>
          </div>
        ))}
        {order.pointsUsed ? (
          <div className="flex justify-between border-t border-border pt-1.5 text-sm">
            <span>點數折抵</span>
            <span>−{formatTWD(order.pointsUsed)}</span>
          </div>
        ) : null}
        <div className="flex justify-between border-t border-border pt-1.5 font-bold">
          <span>實付</span>
          <span>{formatTWD(order.total)}</span>
        </div>
        <p className="text-[13px] text-muted">
          {SITE.storeName}自取・轉帳付款・下單時間 {formatDateTime(order.createdAt)}
        </p>
        {order.termsVersion ? (
          <p className="text-[13px] text-muted" data-testid="terms-consent">
            已同意服務條款與退換貨政策（版本 {order.termsVersion}
            {order.termsAcceptedAt ? `，${formatDateTime(order.termsAcceptedAt)}` : ''}）
          </p>
        ) : null}
        <p className="text-[13px] text-muted">電子發票：{describeInvoice(order.invoice)}</p>
      </Card>
      <Link href="/account" className={buttonClass('secondary', 'md')}>
        回會員中心
      </Link>
    </div>
  );
}
