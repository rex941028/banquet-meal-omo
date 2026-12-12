import type { AdminOrderRow } from '@/lib/data/repo';
import { lotExpiryStatus } from '@/lib/inventory/expiry';
import type { Channel, InventoryLot, Order, OrderStatus } from '@/types/domain';

const INEFFECTIVE_STATUSES = new Set<OrderStatus>(['pending_payment', 'cancelled', 'refunded']);
const CHANNELS: readonly Channel[] = ['online', 'qr', 'store'];
const TREND_DAYS = 14;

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

export interface DailyTrendPoint {
  /** YYYY-MM-DD in Asia/Taipei */
  date: string;
  /** MM/DD label */
  label: string;
  onlineRevenue: number;
  qrRevenue: number;
  storeRevenue: number;
  totalRevenue: number;
  orderCount: number;
}

export interface OmoAnalytics {
  totalRevenue: number;
  totalOrders: number;
  averageOrderValue: number;
  crossChannelMembers: number;
  pointsRedeemedOrders: number;
  qrOrders: number;
  qrRevenue: number;
  qrRevenueShare: number;
  channels: ChannelSummary[];
  topDishes: DishRank[];
  dailyTrend: DailyTrendPoint[];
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

const taipeiDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Taipei',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function toTaipeiDateKey(date: Date): string {
  return taipeiDateFormatter.format(date);
}

function buildRecentDateKeys(now: Date, days: number): string[] {
  const todayKey = toTaipeiDateKey(now);
  const parts = todayKey.split('-').map(Number);
  const y = parts[0] ?? 2026;
  const m = parts[1] ?? 1;
  const d = parts[2] ?? 1;
  const anchorUtc = Date.UTC(y, m - 1, d);
  const keys: string[] = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const dt = new Date(anchorUtc - offset * 86_400_000);
    const yyyy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    keys.push(`${yyyy}-${mm}-${dd}`);
  }
  return keys;
}

/**
 * Computes OMO dashboard KPIs, channel revenue mix, top 5 dishes by historical
 * item revenue, 14-day Asia/Taipei stacked daily trend, and inventory expiry/low-stock counts.
 */
export function computeOmoAnalytics(
  rows: readonly AdminOrderRow[],
  lots: readonly InventoryLot[],
  now = new Date(),
): OmoAnalytics {
  const effective = rows.map((r) => r.order).filter(isEffectiveOrder);
  const totalOrders = effective.length;
  const totalRevenue = effective.reduce((sum, o) => sum + o.total, 0);
  const averageOrderValue = totalOrders > 0 ? Math.round(totalRevenue / totalOrders) : 0;

  const channelMap = new Map<Channel, { orders: number; revenue: number }>(
    CHANNELS.map((c) => [c, { orders: 0, revenue: 0 }]),
  );
  const dishMap = new Map<string, DishRank>();
  const memberChannels = new Map<string, Set<Channel>>();
  let pointsRedeemedOrders = 0;

  const recentKeys = buildRecentDateKeys(now, TREND_DAYS);
  const trendMap = new Map<string, DailyTrendPoint>(
    recentKeys.map((date) => [
      date,
      {
        date,
        label: date.slice(5).replace('-', '/'),
        onlineRevenue: 0,
        qrRevenue: 0,
        storeRevenue: 0,
        totalRevenue: 0,
        orderCount: 0,
      },
    ]),
  );

  for (const order of effective) {
    const bucket = channelMap.get(order.channel);
    if (bucket) {
      bucket.orders += 1;
      bucket.revenue += order.total;
    }

    if (order.pointsUsed > 0) {
      pointsRedeemedOrders += 1;
    }

    if (order.memberId) {
      let set = memberChannels.get(order.memberId);
      if (!set) {
        set = new Set<Channel>();
        memberChannels.set(order.memberId, set);
      }
      set.add(order.channel);
    }

    const dayPoint = trendMap.get(toTaipeiDateKey(new Date(order.createdAt)));
    if (dayPoint) {
      if (order.channel === 'online') dayPoint.onlineRevenue += order.total;
      else if (order.channel === 'qr') dayPoint.qrRevenue += order.total;
      else if (order.channel === 'store') dayPoint.storeRevenue += order.total;
      dayPoint.totalRevenue += order.total;
      dayPoint.orderCount += 1;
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

  let crossChannelMembers = 0;
  for (const channels of memberChannels.values()) {
    if (channels.size >= 2) crossChannelMembers += 1;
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
    averageOrderValue,
    crossChannelMembers,
    pointsRedeemedOrders,
    qrOrders: qr.orders,
    qrRevenue: qr.revenue,
    qrRevenueShare: sharePercent(qr.revenue, totalRevenue),
    channels,
    topDishes,
    dailyTrend: recentKeys.map((k) => trendMap.get(k)!),
    expiredLots,
    expiringSoonLots,
    lowStockLots,
  };
}
