import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getRepo } from '@/lib/data';
import { CHANNEL_LABEL, STATUS_LABEL, STATUS_TONE, orderTimeline } from '@/lib/orders/status';
import { formatDateTime, formatTWD } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Card, CardTitle } from '@/components/ui/card';
import { IconCheck } from '@/components/common/icons';
import { OrderActionPanel } from '@/components/features/admin/order-action-panel';

export default async function AdminOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const repo = getRepo();
  const row = await repo.getAdminOrder(id);
  if (!row) notFound();

  const { order, customerName } = row;
  const [event, locations] = await Promise.all([
    order.eventId ? repo.getEvent(order.eventId) : Promise.resolve(null),
    repo.listLocations(),
  ]);
  const pickupLocationName = order.pickupLocationId
    ? (locations.find((l) => l.id === order.pickupLocationId)?.name ?? order.pickupLocationId)
    : null;
  const steps = orderTimeline(order);

  return (
    <div className="flex max-w-4xl flex-col gap-5">
      <p className="text-sm text-muted">
        <Link href="/admin/orders">訂單</Link> › {order.number}
      </p>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-mono text-2xl font-bold">{order.number}</h1>
          <p className="text-sm text-muted">
            {customerName}・{CHANNEL_LABEL[order.channel]}・下單時間 {formatDateTime(order.createdAt)}
          </p>
        </div>
        <Badge tone={STATUS_TONE[order.status]}>{STATUS_LABEL[order.status]}</Badge>
      </div>

      <OrderActionPanel key={order.id} order={order} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card className="gap-2">
          <CardTitle>商品明細與金額</CardTitle>
          {order.items.map((item) => (
            <div key={item.productId} className="flex justify-between text-sm">
              <span>
                {item.name} × {item.qty}
              </span>
              <span>{formatTWD(item.unitPrice * item.qty)}</span>
            </div>
          ))}
          <div className="flex justify-between border-t border-border pt-2 text-sm">
            <span>小計</span>
            <span>{formatTWD(order.subtotal)}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span>運費</span>
            <span>{order.shippingFee ? formatTWD(order.shippingFee) : '免運'}</span>
          </div>
          {order.discount ? (
            <div className="flex justify-between text-sm">
              <span>宴席優惠</span>
              <span>−{formatTWD(order.discount)}</span>
            </div>
          ) : null}
          {order.pointsUsed ? (
            <div className="flex justify-between text-sm">
              <span>點數折抵</span>
              <span>−{formatTWD(order.pointsUsed)}</span>
            </div>
          ) : null}
          <div className="flex justify-between border-t border-border pt-2 text-base font-bold">
            <span>實付金額</span>
            <span>{formatTWD(order.total)}</span>
          </div>
        </Card>

        <Card className="gap-2">
          <CardTitle>配送／取貨與來源資訊</CardTitle>
          <p className="text-sm">
            <span className="text-muted">取貨方式：</span>
            {order.channel === 'store' ? '門市現場 POS' : order.fulfillment === 'pickup' ? '會館門市自取' : '冷凍宅配'}
          </p>
          {order.shippingAddress ? (
            <p className="text-sm">
              <span className="text-muted">收件資訊：</span>
              {order.shippingAddress.recipient}・{order.shippingAddress.city}
              {order.shippingAddress.district}
              {order.shippingAddress.line}
            </p>
          ) : null}
          {pickupLocationName ? (
            <p className="text-sm">
              <span className="text-muted">門市據點：</span>
              {pickupLocationName}
            </p>
          ) : null}
          {order.pickupToken ? (
            <p className="text-sm">
              <span className="text-muted">取貨碼：</span>
              <span className="font-mono font-bold tracking-widest">{order.pickupToken}</span>
              {order.status === 'refunded' ? <span className="ml-2 text-primary-hover">（已退款失效）</span> : null}
            </p>
          ) : null}
          {order.pickedUpAt ? (
            <p className="text-sm">
              <span className="text-muted">核銷時間：</span>
              {formatDateTime(order.pickedUpAt)}
            </p>
          ) : null}
          {order.expiresAt && order.status === 'pending_payment' ? (
            <p className="text-sm">
              <span className="text-muted">付款保留至：</span>
              {formatDateTime(order.expiresAt)}
            </p>
          ) : null}
          {event ? (
            <p className="text-sm">
              <span className="text-muted">來源喜宴：</span>
              <Link href={`/admin/events/${event.id}/card`} className="font-bold underline-offset-2 hover:underline">
                {event.coupleName}（{event.eventDate}）
              </Link>
            </p>
          ) : null}
        </Card>
      </div>

      {order.status !== 'cancelled' && order.status !== 'pending_payment' && order.status !== 'refunded' ? (
        <Card className="gap-1">
          <CardTitle className="mb-2">訂單進度</CardTitle>
          <ol>
            {steps.map((s, i) => (
              <li key={s.label} className="flex min-h-12 gap-3">
                <div className="flex flex-col items-center">
                  {s.done ? (
                    <span className="flex size-[22px] items-center justify-center rounded-full bg-success text-white">
                      <IconCheck size={14} />
                    </span>
                  ) : (
                    <span className="size-[22px] rounded-full border-2 border-input bg-card" />
                  )}
                  {i < steps.length - 1 ? <span className="w-0.5 flex-1 bg-border" /> : null}
                </div>
                <div>
                  <p className="font-bold">{s.label}</p>
                  <p className="text-[13px] text-muted">{s.label === '已取貨' && order.pickedUpAt ? formatDateTime(order.pickedUpAt) : s.note}</p>
                </div>
              </li>
            ))}
          </ol>
        </Card>
      ) : null}
    </div>
  );
}
