import type { AdminOrderRow } from '@/lib/data/repo';
import { lotExpiryStatus } from '@/lib/inventory/expiry';
import type { Channel, InventoryLot, Order, OrderStatus } from '@/types/domain';

const INEFFECTIVE_STATUSES = new Set<OrderStatus>(['pending_payment', 'cancelled', 'refunded']);
const CHANNELS: readonly Channel[] = ['online', 'qr', 'store'];

export interface ChannelSummary {
  channel: Channel;
  orders: number;
  revenue: number;
  sharePercent: number;
}

export interface DishRank {
  productId: string;
  name: string;
  qtySold: number;
  revenue: number;
}

export interface OmoAnalytics {
  totalRevenue: number;
  totalOrders: number;
  qrOrders: number;
  qrRevenue: number;
  qrRevenueShare: number;
  channels: ChannelSummary[];
  topDishes: DishRank[];
  expiredLots: number;
  expiringSoonLots: number;
  lowStockLots: number;
}

export function isEffectiveOrder(order: Pick<Order, 'status'>): boolean {
  return !INEFFECTIVE_STATUSES.has(order.status);
}

function sharePercent(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part * 100) / total);
}

/**
 * Computes OMO dashboard KPIs, channel revenue mix, top 5 dishes by historical
 * item revenue, and inventory expiry/low-stock counts.
 */
export function computeOmoAnalytics(
  rows: readonly AdminOrderRow[],
  lots: readonly InventoryLot[],
  now = new Date(),
): OmoAnalytics {
  const effective = rows.map((r) => r.order).filter(isEffectiveOrder);
  const totalOrders = effective.length;
  const totalRevenue = effective.reduce((sum, o) => sum + o.total, 0);

  const channelMap = new Map<Channel, { orders: number; revenue: number }>(
    CHANNELS.map((c) => [c, { orders: 0, revenue: 0 }]),
  );
  const dishMap = new Map<string, DishRank>();

  for (const order of effective) {
    const bucket = channelMap.get(order.channel);
    if (bucket) {
      bucket.orders += 1;
      bucket.revenue += order.total;
    }
    for (const item of order.items) {
      const existing = dishMap.get(item.productId);
      const itemRevenue = item.unitPrice * item.qty;
      if (existing) {
        existing.qtySold += item.qty;
        existing.revenue += itemRevenue;
      } else {
        dishMap.set(item.productId, {
          productId: item.productId,
          name: item.name,
          qtySold: item.qty,
          revenue: itemRevenue,
        });
      }
    }
  }

  const channels: ChannelSummary[] = CHANNELS.map((channel) => {
    const bucket = channelMap.get(channel)!;
    return {
      channel,
      orders: bucket.orders,
      revenue: bucket.revenue,
      sharePercent: sharePercent(bucket.revenue, totalRevenue),
    };
  });

  const qr = channelMap.get('qr')!;
  const topDishes = Array.from(dishMap.values())
    .sort((a, b) => b.revenue - a.revenue || b.qtySold - a.qtySold || a.name.localeCompare(b.name, 'zh-Hant'))
    .slice(0, 5);

  let expiredLots = 0;
  let expiringSoonLots = 0;
  let lowStockLots = 0;

  for (const lot of lots) {
    const expiry = lotExpiryStatus(lot.expiresOn, now);
    if (expiry.status === 'expired') {
      expiredLots += 1;
    } else {
      if (expiry.status === 'expiring_soon') expiringSoonLots += 1;
      if (lot.qty <= 2) lowStockLots += 1;
    }
  }

  return {
    totalRevenue,
    totalOrders,
    qrOrders: qr.orders,
    qrRevenue: qr.revenue,
    qrRevenueShare: sharePercent(qr.revenue, totalRevenue),
    channels,
    topDishes,
    expiredLots,
    expiringSoonLots,
    lowStockLots,
  };
}
