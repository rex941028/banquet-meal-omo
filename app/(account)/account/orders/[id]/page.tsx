import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { formatDate, formatDateTime, formatTWD } from '@/lib/utils';
import { lastPickupDay } from '@/lib/orders/pickup-deadline';
import { REFUND_DAYS } from '@/lib/refunds/rules';
import { describeInvoice } from '@/lib/orders/invoice';
import { formatSlot, slotsForReschedule } from '@/lib/orders/pickup-slots';
import { reschedulePickup } from '@/app/actions/orders';
import { SlotPicker } from '@/components/features/checkout/slot-picker';
import { SubmitButton } from '@/components/common/submit-button';
import { STATUS_LABEL, STATUS_TONE } from '@/lib/orders/status';
import { Badge } from '@/components/ui/badge';
import { Card, CardTitle } from '@/components/ui/card';
import { buttonClass } from '@/components/ui/button';
import { passHref } from '@/lib/wallet/wallet';
import { OrderReviews } from '@/components/features/reviews/order-reviews';
import { OrderProgress } from '@/components/common/order-progress';
import { Breadcrumbs } from '@/components/common/breadcrumbs';
import { Notice } from '@/components/ui/notice';
import { cancelOrder, reorder } from '@/app/actions/orders';
import { cancelNotice } from '@/lib/orders/cancel-notice';
import { SITE } from '@/lib/content/site';

export const metadata: Metadata = { title: '訂單明細' };

const SLOT_NOTICE: Record<string, { tone: 'success' | 'danger'; text: string }> = {
  ok: { tone: 'success', text: '已改好取貨時段，取貨碼不變。' },
  already: { tone: 'success', text: '這已經是你目前的取貨時段。' },
  SLOT_FULL: { tone: 'danger', text: '這個時段剛好額滿了，請改選其他時段。' },
  SLOT_INVALID: { tone: 'danger', text: '這個時段無法選擇（已開始或超過取貨期限），請改選其他時段。' },
  NOT_CHANGEABLE: { tone: 'danger', text: '這筆訂單已無法改時段。' },
  NOT_FOUND: { tone: 'danger', text: '找不到這筆訂單。' },
};

export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ cancel?: string; slot?: string; review?: string; item?: string }>;
}) {
  const { id } = await params;
  const { cancel, slot: slotResult, review, item } = await searchParams;
  const member = await requireRole(['customer', 'staff', 'admin'], `/account/orders/${id}`);
  const order = await getRepo().getOrder(id);
  // RLS already hides other members' orders; this check keeps demo mode equally strict.
  if (!order || order.memberId !== member.id) notFound();
  const [refunds, reviews] = await Promise.all([
    getRepo().listRefunds({ orderId: order.id }),
    getRepo().listReviews({ orderId: order.id, memberId: member.id, includeHidden: true }),
  ]);
  const now = new Date();
  const changeable =
    (order.status === 'pending_payment' || order.status === 'ready_for_pickup') &&
    (!order.pickupDueAt || new Date(order.pickupDueAt) > now) &&
    order.pickupLocationId !== null;
  const moveTo = changeable
    ? slotsForReschedule(await getRepo().listPickupSlots(order.pickupLocationId!), order.pickupDueAt, now).filter((s) => s.id !== order.pickupSlot?.id)
    : [];
  const slotNotice = slotResult ? SLOT_NOTICE[slotResult] : undefined;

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
          <CardTitle>取貨憑證</CardTitle>
          {/* 32.1 AC-3: the QR lives only in the wallet; this page links there. */}
          <p className="text-[15px]">取貨 QR 放在票夾，到門市時打開出示就可以取貨。</p>
          <Link href={passHref(order.id)} className={buttonClass('primary', 'md', 'w-full')}>
            到票夾出示取貨 QR
          </Link>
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

      {slotNotice ? <Notice tone={slotNotice.tone}>{slotNotice.text}</Notice> : null}

      {order.pickupSlot || moveTo.length > 0 ? (
        <Card className="gap-2">
          <CardTitle>取貨時段</CardTitle>
          <p>{order.pickupSlot ? formatSlot(order.pickupSlot) : '尚未選擇時段'}・[會館名稱] 一樓櫃檯</p>
          {moveTo.length > 0 ? (
            <form action={reschedulePickup} className="flex flex-col gap-2">
              <input type="hidden" name="orderId" value={order.id} />
              <SlotPicker
                name="slotId"
                slots={moveTo.map((s) => ({ id: s.id, label: formatSlot(s), full: false, left: s.capacity - s.booked }))}
              />
              <SubmitButton variant="secondary" pendingText="更改中…">
                改到這個時段
              </SubmitButton>
              <p className="text-[13px] text-muted">只能改到取貨期限內、還有名額的時段；取貨碼不變。</p>
            </form>
          ) : null}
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

      {order.preorder ? (
        <Card className="gap-1" aria-label="預購取貨日">
          <CardTitle className="mb-1">預購・{order.preorder.title}</CardTitle>
          <p className="text-[15px]">取貨日 {formatDate(`${order.preorder.pickupOn}T12:00:00+08:00`)}，取貨期限從這天起算。</p>
        </Card>
      ) : null}

      <Card className="gap-1.5">
        <CardTitle className="mb-1">商品與金額</CardTitle>
        {order.items.map((i) => (
          <div key={i.productId} className="flex justify-between gap-2 text-sm">
            <span>
              {i.name} × {i.qty}
              {i.addonQty ? <span className="text-muted">（其中 {i.addonQty} 份加購價）</span> : null}
              {i.components ? <span className="block text-[13px] text-muted">內含 {i.components.map((c) => `${c.name} × ${c.qty}`).join('、')}</span> : null}
            </span>
            <span>{formatTWD(i.unitPrice * i.qty)}</span>
          </div>
        ))}
        {order.addonDiscount ? (
          <div className="flex justify-between border-t border-border pt-1.5 text-sm">
            <span>加購價優惠</span>
            <span>−{formatTWD(order.addonDiscount)}</span>
          </div>
        ) : null}
        {order.gifts.map((g) => (
          <div key={`gift-${g.productId}`} className="flex justify-between text-sm">
            <span>
              贈品：{g.name} × {g.qty}
            </span>
            <span>NT$0</span>
          </div>
        ))}
        {order.promotionDiscount ? (
          <div className="flex justify-between border-t border-border pt-1.5 text-sm">
            <span>活動「{order.promotionTitle}」</span>
            <span>−{formatTWD(order.promotionDiscount)}</span>
          </div>
        ) : null}
        {order.discount ? (
          <div className="flex justify-between border-t border-border pt-1.5 text-sm">
            <span>優惠券折抵</span>
            <span>−{formatTWD(order.discount)}</span>
          </div>
        ) : null}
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
      <OrderReviews order={order} reviews={reviews} result={review} resultItem={item} />
      {order.items.length > 0 && order.status !== 'pending_payment' ? (
        <form action={reorder}>
          <input type="hidden" name="orderId" value={order.id} />
          <SubmitButton pendingText="放進購物車中…" className="w-full">
            再買一次
          </SubmitButton>
          <p className="mt-1.5 text-center text-[13px] text-muted">照這筆訂單的數量放進購物車；售完或下架的商品會在購物車告訴你。</p>
        </form>
      ) : null}
      <Link href="/account" className={buttonClass('secondary', 'md')}>
        回會員中心
      </Link>
    </div>
  );
}
