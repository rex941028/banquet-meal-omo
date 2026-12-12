import { describe, expect, it } from 'vitest';
import type { AdminOrderRow } from '@/lib/data/repo';
import type { InventoryLot } from '@/types/domain';
import { computeOmoAnalytics } from '@/lib/orders/analytics';

function makeRow(patch: Partial<AdminOrderRow['order']>): AdminOrderRow {
  return {
    customerName: '陳小美',
    order: {
      id: 'o-1',
      number: 'BM202612120001',
      memberId: 'm-1',
      channel: 'online',
      eventId: null,
      fulfillment: 'delivery',
      status: 'paid',
      paymentMethod: 'card',
      subtotal: 1000,
      shippingFee: 0,
      discount: 0,
      pointsUsed: 0,
      total: 1000,
      pickupLocationId: null,
      pickupToken: null,
      pickedUpAt: null,
      shippingAddress: null,
      createdAt: '2026-12-12T02:00:00Z',
      expiresAt: null,
      items: [],
      ...patch,
    },
  };
}

describe('computeOmoAnalytics', () => {
  const now = new Date('2026-12-12T10:00:00+08:00');

  it('returns zeroed metrics without NaN when there are no effective orders', () => {
    const rows: AdminOrderRow[] = [
      makeRow({ id: '1', status: 'pending_payment', total: 500 }),
      makeRow({ id: '2', status: 'cancelled', total: 600 }),
      makeRow({ id: '3', status: 'refunded', total: 700, channel: 'qr' }),
    ];
    const res = computeOmoAnalytics(rows, [], now);
    expect(res.totalOrders).toBe(0);
    expect(res.totalRevenue).toBe(0);
    expect(res.qrOrders).toBe(0);
    expect(res.qrRevenue).toBe(0);
    expect(res.qrRevenueShare).toBe(0);
    expect(res.channels).toEqual([
      { channel: 'online', orders: 0, revenue: 0, sharePercent: 0 },
      { channel: 'qr', orders: 0, revenue: 0, sharePercent: 0 },
      { channel: 'store', orders: 0, revenue: 0, sharePercent: 0 },
    ]);
    expect(res.topDishes).toEqual([]);
  });

  it('aggregates effective orders by channel and ranks top 5 dishes by historical item revenue', () => {
    const rows: AdminOrderRow[] = [
      makeRow({
        id: '1',
        channel: 'online',
        status: 'delivered',
        total: 2000,
        items: [
          { productId: 'p1', name: '佛跳牆', qty: 1, unitPrice: 1280 },
          { productId: 'p2', name: '紅蟳米糕', qty: 1, unitPrice: 720 },
        ],
      }),
      makeRow({
        id: '2',
        channel: 'qr',
        eventId: 'ajie-xiaowen',
        status: 'ready_for_pickup',
        total: 2500,
        items: [
          // Historical price snapshot differs from order 1 (1280 vs 1250)
          { productId: 'p1', name: '佛跳牆', qty: 2, unitPrice: 1250 },
        ],
      }),
      makeRow({
        id: '3',
        channel: 'store',
        status: 'picked_up',
        total: 500,
        items: [
          { productId: 'p3', name: '東坡肉', qty: 1, unitPrice: 500 },
          { productId: 'p4', name: '魚翅羹', qty: 1, unitPrice: 680 },
          { productId: 'p5', name: '五柳枝', qty: 1, unitPrice: 760 },
          { productId: 'p6', name: '八寶飯', qty: 1, unitPrice: 400 },
        ],
      }),
      makeRow({
        id: '4',
        channel: 'qr',
        status: 'refunded',
        total: 9999,
        items: [{ productId: 'p6', name: '八寶飯', qty: 10, unitPrice: 999 }],
      }),
    ];

    const res = computeOmoAnalytics(rows, [], now);
    expect(res.totalOrders).toBe(3);
    expect(res.totalRevenue).toBe(5000);
    expect(res.qrOrders).toBe(1);
    expect(res.qrRevenue).toBe(2500);
    expect(res.qrRevenueShare).toBe(50);
    expect(res.channels).toEqual([
      { channel: 'online', orders: 1, revenue: 2000, sharePercent: 40 },
      { channel: 'qr', orders: 1, revenue: 2500, sharePercent: 50 },
      { channel: 'store', orders: 1, revenue: 500, sharePercent: 10 },
    ]);
    expect(res.topDishes).toHaveLength(5);
    expect(res.topDishes[0]).toEqual({ productId: 'p1', name: '佛跳牆', qtySold: 3, revenue: 3780 });
    expect(res.topDishes.map((d) => d.productId)).toEqual(['p1', 'p5', 'p2', 'p4', 'p3']);
  });

  it('counts expired, expiring-soon, and non-expired low-stock lots separately', () => {
    const lots: InventoryLot[] = [
      { id: 'l1', productId: 'p1', locationId: 'wh-main', lotNo: 'A1', expiresOn: '2026-12-11', qty: 1 }, // expired (not counted in lowStock)
      { id: 'l2', productId: 'p1', locationId: 'wh-main', lotNo: 'A2', expiresOn: '2026-12-20', qty: 2 }, // expiring_soon + lowStock
      { id: 'l3', productId: 'p1', locationId: 'st-hall', lotNo: 'S1', expiresOn: '2027-06-01', qty: 1 }, // ok + lowStock
      { id: 'l4', productId: 'p1', locationId: 'st-hall', lotNo: 'S2', expiresOn: '2027-06-01', qty: 10 }, // ok
    ];
    const res = computeOmoAnalytics([], lots, now);
    expect(res.expiredLots).toBe(1);
    expect(res.expiringSoonLots).toBe(1);
    expect(res.lowStockLots).toBe(2);
  });

  it('computes 14-day Asia/Taipei daily trend, AOV, cross-channel members, and points-redeemed orders', () => {
    const rows: AdminOrderRow[] = [
      // 2026-12-11T17:30:00Z is 2026-12-12 01:30 Asia/Taipei (today)
      makeRow({ id: 'a', memberId: 'm1', channel: 'qr', status: 'picked_up', total: 1200, pointsUsed: 100, createdAt: '2026-12-11T17:30:00Z' }),
      // Same member in store 2 days earlier -> cross-channel member!
      makeRow({ id: 'b', memberId: 'm1', channel: 'store', status: 'picked_up', total: 800, pointsUsed: 0, createdAt: '2026-12-10T04:00:00Z' }),
      // Single-channel member
      makeRow({ id: 'c', memberId: 'm2', channel: 'online', status: 'delivered', total: 1000, pointsUsed: 50, createdAt: '2026-12-10T06:00:00Z' }),
      // Older than 14 days (still counted in totals, excluded from 14-day chart window)
      makeRow({ id: 'd', memberId: 'm2', channel: 'online', status: 'delivered', total: 1000, pointsUsed: 0, createdAt: '2026-11-10T06:00:00Z' }),
    ];

    const res = computeOmoAnalytics(rows, [], now);
    expect(res.averageOrderValue).toBe(1000);
    expect(res.crossChannelMembers).toBe(1);
    expect(res.pointsRedeemedOrders).toBe(2);
    expect(res.dailyTrend).toHaveLength(14);
    expect(res.dailyTrend[0]?.date).toBe('2026-11-29');
    expect(res.dailyTrend[13]?.date).toBe('2026-12-12');
    expect(res.dailyTrend[13]).toMatchObject({
      date: '2026-12-12',
      label: '12/12',
      qrRevenue: 1200,
      onlineRevenue: 0,
      storeRevenue: 0,
      totalRevenue: 1200,
      orderCount: 1,
    });
    const dec10 = res.dailyTrend.find((d) => d.date === '2026-12-10')!;
    expect(dec10).toMatchObject({
      onlineRevenue: 1000,
      storeRevenue: 800,
      qrRevenue: 0,
      totalRevenue: 1800,
      orderCount: 2,
    });
  });
});
