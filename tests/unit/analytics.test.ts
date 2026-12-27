import { afterEach, describe, expect, it, vi } from 'vitest';
import type { InventoryLot, Order, PointEntry, Product, Refund } from '@/types/domain';
import type { AnalyticsSource } from '@/types/analytics';
import type { StockAlert } from '@/lib/inventory/alerts';
import { computeReport, netOrder, parseDays, parseRange, periodOf, rangeOf, tpeDay } from '@/lib/analytics/metrics';
import { coPurchase, topPairs } from '@/lib/analytics/co-purchase';
import { reportToCsv, parseSection } from '@/lib/analytics/csv';
import { todayAlerts } from '@/lib/analytics/today';
import { KPI_TARGETS, kpiCards, MIN_SAMPLE } from '@/lib/analytics/kpis';
import { DEFAULT_INPUT, sanitize, scenarioInput, simulate, baseFromActuals } from '@/lib/analytics/simulate';
import { ruleInsights, promptFacts } from '@/lib/analytics/insights';
import { aiSummary, buildPrompt, parseBullets } from '@/lib/analytics/ai-summary';
import { demoHistory, DEMO_DAYS } from '@/lib/analytics/demo-history';
import { apiAuthorized } from '@/lib/analytics/api-auth';
import { CONNECTORS, connectorState } from '@/lib/integrations/registry';
import { memoryRepo, resetMemoryStore } from '@/lib/data/memory';

// 2026-12-19 12:00 Taipei.
const NOW = new Date('2026-12-19T04:00:00Z');

const product = (id: string, name: string, category: string, price: number): Product =>
  ({ id, slug: id, name, category, price, isActive: true, status: 'ready' }) as Product;
const P = [product('p1', '佛跳牆', '主菜', 1280), product('p2', '紅燒蹄膀', '主菜', 680), product('p3', '芋泥', '甜點', 200), product('p4', '烏魚子', '冷盤', 900)];
P[2]!.storageType = 'ambient';
for (const p of [P[0]!, P[1]!, P[3]!]) p.storageType = 'frozen';

let seq = 0;
const order = (o: Partial<Order> & { day: string; lines: [string, number][] }): Order => {
  const items = o.lines.map(([pid, qty]) => {
    const p = P.find((x) => x.id === pid)!;
    return { productId: pid, name: p.name, qty, unitPrice: p.price };
  });
  const subtotal = items.reduce((s, i) => s + i.qty * i.unitPrice, 0);
  seq += 1;
  return {
    id: `o${seq}`, number: `N${seq}`, memberId: 'm1', status: 'picked_up', paymentMethod: 'transfer', subtotal, pointsUsed: 0, promotionDiscount: 0, addonDiscount: 0, discount: 0, total: subtotal,
    pickupLocationId: null, pickupToken: null, pickedUpAt: null, pickupDueAt: null, expiresAt: null,
    createdAt: `${o.day}T03:00:00Z`, items, ...o,
  } as Order;
};

const lot = (id: string, productId: string, expiresOn: string, qty: number): InventoryLot => ({ id, productId, locationId: 'store', lotNo: id.toUpperCase(), expiresOn, qty });

/** 30.3 alerts as stock_alert_snapshot returns them (the rules themselves are tested in stock-alerts.test.ts). */
const lotAlert = (l: InventoryLot, daysLeft: number): StockAlert => ({
  kind: daysLeft < 0 ? 'expired' : 'expiring',
  level: daysLeft < 0 ? 'expired' : daysLeft <= 7 ? 'd7' : 'd30',
  productId: l.productId,
  productName: P.find((p) => p.id === l.productId)!.name,
  lotId: l.id,
  lotNo: l.lotNo,
  locationId: l.locationId,
  qty: l.qty,
  safetyStock: null,
  expiresOn: l.expiresOn,
  daysLeft,
});
const stockAlert = (productId: string, qty: number, safetyStock = 3): StockAlert => ({
  kind: 'low_stock',
  level: qty <= 0 ? 'out' : 'low',
  productId,
  productName: P.find((p) => p.id === productId)!.name,
  lotId: null,
  lotNo: null,
  locationId: 'store',
  qty,
  safetyStock,
  expiresOn: null,
  daysLeft: null,
});

function source(extra: Partial<AnalyticsSource> = {}): AnalyticsSource {
  return { sample: false, orders: [], products: P, lots: [], pointEntries: [], returns: [], refunds: [], openChatFollowups: 0, stockAlerts: [], ...extra };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('補充 US-13.1 sales report', () => {
  it('[補充][US-13.1][AC-1] counts only confirmed orders, fills every day and compares with the previous period', () => {
    const orders = [
      order({ day: '2026-12-19', lines: [['p1', 1]] }),
      order({ day: '2026-12-18', lines: [['p2', 2]], status: 'ready_for_pickup' }),
      order({ day: '2026-12-18', lines: [['p1', 1]], status: 'pending_payment' }),
      order({ day: '2026-12-17', lines: [['p3', 1]], status: 'cancelled' }),
      order({ day: '2026-12-10', lines: [['p2', 1]] }), // previous 7-day period
    ];
    const r = computeReport(source({ orders }), 7, NOW);
    expect(r.from).toBe('2026-12-13');
    expect(r.to).toBe('2026-12-19');
    expect(r.revenue.total).toBe(1280 + 1360);
    expect(r.revenue.orders).toBe(2);
    expect(r.revenue.aov).toBe(1320);
    expect(r.revenue.daily).toHaveLength(7);
    expect(r.revenue.daily.find((d) => d.day === '2026-12-15')).toEqual({ day: '2026-12-15', revenue: 0, orders: 0 });
    expect(r.revenue.previousTotal).toBe(680);
    expect(r.revenue.change).toBeCloseTo((2640 - 680) / 680);
    expect(r.ops.placed).toBe(4);
    expect(r.ops.cancelRate).toBe(0.25);
  });

  it('[補充][US-13.1][AC-1] uses Taipei calendar days and a safe default period', () => {
    expect(tpeDay('2026-12-18T16:30:00Z')).toBe('2026-12-19');
    expect(periodOf(30, NOW)).toEqual({ from: '2026-11-20', to: '2026-12-19' });
    expect(parseDays('90')).toBe(90);
    expect(parseDays('365')).toBe(30);
    expect(parseDays(undefined)).toBe(30);
  });

  it('[補充][US-13.1][AC-1] totals revenue, units and orders by product and category, matching the order lines', () => {
    const orders = [
      order({ day: '2026-11-01', lines: [['p2', 1]], memberId: 'old' }),
      order({ day: '2026-12-18', lines: [['p2', 1]], memberId: 'old' }),
      order({ day: '2026-12-18', lines: [['p1', 1], ['p3', 2]], memberId: 'new' }),
      order({ day: '2026-12-19', lines: [['p1', 1]], memberId: 'new' }),
      order({ day: '2026-12-19', lines: [['p3', 1]], memberId: null }),
    ];
    const r = computeReport(source({ orders }), 7, NOW);
    expect(r.products.map((t) => [t.name, t.qty, t.orders, t.revenue])).toEqual([
      ['佛跳牆', 2, 2, 2560],
      ['紅燒蹄膀', 1, 1, 680],
      ['芋泥', 3, 2, 600],
    ]);
    expect(r.categories.map((c) => [c.category, c.qty, c.orders, c.revenue])).toEqual([
      ['主菜', 3, 3, 3240],
      ['甜點', 3, 2, 600],
    ]);
    expect(r.categories.reduce((s, c) => s + c.share, 0)).toBeCloseTo(1);
    const lineSum = orders.filter((o) => tpeDay(o.createdAt) >= r.from).flatMap((o) => o.items).reduce((s, i) => s + i.qty * i.unitPrice, 0);
    expect(r.revenue.itemsValue).toBe(lineSum);
    expect(r.revenue.total).toBe(r.revenue.itemsValue - r.revenue.pointsDeducted);
  });

  it('[補充][US-13.3][AC-1] tells new customers from returning ones and counts repeat buyers', () => {
    const orders = [
      order({ day: '2026-11-01', lines: [['p2', 1]], memberId: 'old' }),
      order({ day: '2026-12-18', lines: [['p2', 1]], memberId: 'old' }),
      order({ day: '2026-12-18', lines: [['p1', 1]], memberId: 'new' }),
      order({ day: '2026-12-19', lines: [['p1', 1]], memberId: 'new' }),
      order({ day: '2026-12-19', lines: [['p3', 1]], memberId: null }),
      order({ day: '2026-12-19', lines: [['p3', 1]], memberId: 'unpaid', status: 'pending_payment' }),
    ];
    const r = computeReport(source({ orders }), 7, NOW);
    expect(r.customers).toEqual({ active: 2, newCustomers: 1, returning: 1, repeatRate: 0.5, guestOrders: 1 });
  });

  it('[補充][US-13.1][AC-2] rejects a reversed or too-long range and shows an empty report for a quiet one', () => {
    expect(parseRange({ from: '2026-12-10', to: '2026-12-01' })).toEqual({ range: null, error: 'reversed' });
    expect(parseRange({ from: '2025-01-01', to: '2026-12-01' })).toEqual({ range: null, error: 'too_long' });
    expect(parseRange({ from: '2026-12-01', to: '2026-12-10' }).range).toEqual({ from: '2026-12-01', to: '2026-12-10', days: 10, preset: null });
    expect(parseRange({ from: '2026-02-30', to: '2026-12-10', days: '7' }, NOW).range).toMatchObject({ preset: 7, from: '2026-12-13' });
    const r = computeReport(source({ orders: [order({ day: '2026-12-01', lines: [['p1', 1]] })] }), rangeOf('2026-12-10', '2026-12-12'), NOW);
    expect(r.revenue).toMatchObject({ total: 0, orders: 0 });
    expect(r.products).toEqual([]);
    expect(r.revenue.daily).toHaveLength(3);
  });

  it('[補充][US-13.1][AC-3] takes returns, refunds and the points share off revenue and units', () => {
    const returned = order({ day: '2026-12-18', lines: [['p1', 1], ['p3', 2]], status: 'picked_up', pointsUsed: 168 });
    returned.total = returned.subtotal - 168; // 1680 − 168 = 1512
    const overdue = order({ day: '2026-12-18', lines: [['p2', 1], ['p3', 1]], status: 'overdue' });
    const refunded = order({ day: '2026-12-18', lines: [['p1', 1]], status: 'refunded' });
    const returns = [{ id: 'r1', orderId: returned.id, createdAt: '2026-12-19T01:00:00Z', items: [{ productId: 'p3', qty: 1 }] }];
    const r = computeReport(source({ orders: [returned, overdue, refunded], returns }), 7, NOW);
    expect(r.products.map((p) => [p.name, p.qty, p.revenue])).toEqual([
      ['佛跳牆', 1, 1280],
      ['紅燒蹄膀', 1, 680],
      ['芋泥', 1, 200],
    ]);
    // Returned NT$200 of a NT$1,680 order paid NT$1,512: its refund is 1512×200/1680 = 180 (same rule as order_refunds).
    expect(netOrder(returned, new Map(P.map((p) => [p.id, p])), new Map([['p3', 1]]))).toMatchObject({ paid: 1332, points: 148 });
    // Overdue: frozen 紅燒蹄膀 is kept (not refunded), ambient 芋泥 is refunded.
    expect(r.revenue.total).toBe(1332 + 680);
    expect(r.revenue.itemsValue - r.revenue.pointsDeducted).toBe(r.revenue.total);
    expect(r.revenue.orders).toBe(2);
  });

  // The case found in review: a NT$1,280 dish with a NT$100 coupon and no points showed 100 points.
  it.each([
    ['only a coupon', { discount: 100 }, { paid: 1180, points: 0, promotion: 0, addon: 0, coupon: 100 }],
    ['only points', { pointsUsed: 100 }, { paid: 1180, points: 100, promotion: 0, addon: 0, coupon: 0 }],
    ['a coupon and points', { discount: 100, pointsUsed: 50 }, { paid: 1130, points: 50, promotion: 0, addon: 0, coupon: 100 }],
    ['all four', { promotionDiscount: 80, addonDiscount: 40, discount: 100, pointsUsed: 60 }, { paid: 1000, points: 60, promotion: 80, addon: 40, coupon: 100 }],
  ])('[補充][US-13.1][AC-1] reports each deduction under its own name: %s', (_name, used, expected) => {
    const o = order({ day: '2026-12-18', lines: [['p1', 1]], total: expected.paid, ...used });
    expect(netOrder(o, new Map(P.map((p) => [p.id, p])), new Map())).toMatchObject(expected);
    const { revenue } = computeReport(source({ orders: [o] }), 7, NOW);
    expect(revenue).toMatchObject({ itemsValue: 1280, total: expected.paid, pointsDeducted: expected.points, promotionDeducted: expected.promotion, addonDeducted: expected.addon, couponDeducted: expected.coupon });
  });

  it('[補充][US-13.1][AC-3] splits the deductions of a partly returned order and still adds up to the paid amount', () => {
    // 1280 + 2 × 200 = 1680; 1680 − 100 − 30 − 77 − 53 = 1420.
    const o = order({ day: '2026-12-18', lines: [['p1', 1], ['p3', 2]], promotionDiscount: 100, addonDiscount: 30, discount: 77, pointsUsed: 53, total: 1420 });
    const back = (qty: number) => netOrder(o, new Map(P.map((p) => [p.id, p])), new Map([['p3', qty]]));
    // One 芋泥 back refunds floor(1420 × 200 / 1680) = 169 and floor(53 × 200 / 1680) = 6 points.
    expect(back(1)).toMatchObject({ paid: 1251, points: 47, promotion: 89, addon: 27, coupon: 66 });
    for (const qty of [0, 1, 2]) {
      const n = back(qty);
      expect(n.lines.reduce((s, l) => s + l.value, 0) - n.points - n.promotion - n.addon - n.coupon).toBe(n.paid);
    }
    const returns = [{ id: 'r1', orderId: o.id, createdAt: '2026-12-19T01:00:00Z', items: [{ productId: 'p3', qty: 1 }] }];
    const csv = reportToCsv(computeReport(source({ orders: [o], returns }), 7, NOW), 'summary');
    for (const row of ['活動折扣,89', '加購折扣,27', '優惠券折抵,66', '點數折抵,47', '營收（實收）,1251']) expect(csv).toContain(row);
  });

  it('[補充][US-13.3][AC-2] flags lots expiring within 30 days and slow movers with stock', () => {
    const lots = [lot('a', 'p1', '2026-12-24', 3), lot('b', 'p2', '2027-06-01', 9), lot('c', 'p4', '2027-01-10', 5), lot('d', 'p3', '2026-12-20', 0)];
    const orders = [order({ day: '2026-12-19', lines: [['p1', 2], ['p2', 3]] })];
    // Lot d has nothing left, and b is more than 30 days away: 30.3 lists only a and c.
    const stockAlerts = [lotAlert(lots[2]!, 22), lotAlert(lots[0]!, 5)];
    const r = computeReport(source({ orders, lots, stockAlerts }), 7, NOW);
    expect(r.inventory.onHand).toBe(17);
    expect(r.inventory.expiring.map((l) => [l.lotNo, l.daysLeft])).toEqual([
      ['A', 5],
      ['C', 22],
    ]);
    expect(r.inventory.slow.map((s) => s.name)).toEqual(['烏魚子']);
    expect(r.inventory.coverDays).toBe(Math.round(17 / (5 / 7)));
  });

  it('[補充][US-13.3][AC-3] reports pickup, overdue and return rates, points and open refunds', () => {
    const orders = [
      order({ day: '2026-12-15', lines: [['p1', 1]], status: 'picked_up' }),
      order({ day: '2026-12-15', lines: [['p1', 1]], status: 'picked_up' }),
      order({ day: '2026-12-15', lines: [['p1', 1]], status: 'overdue' }),
      order({ day: '2026-12-15', lines: [['p1', 1]], status: 'returned' }),
    ];
    const pe = (kind: PointEntry['kind'], delta: number) => ({ id: kind, memberId: 'm1', orderId: null, delta, reason: '', kind, createdAt: '2026-12-16T00:00:00Z', expiresAt: null, remaining: null, sourceExpiresAt: null });
    const refunds = [{ id: 'r1', orderId: 'o', orderNumber: 'N', source: 'return', returnId: null, amount: 640, dueAt: '2026-12-30T00:00:00Z', refundedAt: null, refundedBy: null, createdAt: '2026-12-15T00:00:00Z' } as Refund];
    const r = computeReport(source({ orders, pointEntries: [pe('earn', 50), pe('redeem', -20), pe('expire', -5)], refunds }), 7, NOW);
    expect(r.ops.pickupRate).toBe(0.75);
    expect(r.ops.overdueRate).toBe(0.25);
    expect(r.ops.returnRate).toBe(0.25);
    expect(r.ops).toMatchObject({ pointsIssued: 50, pointsRedeemed: 20, pointsExpired: 5, refundsOpen: 1, refundsOpenAmount: 640 });
  });

  it('[補充][US-13.3][AC-4] counts products bought together in paid orders only', () => {
    const orders = [
      order({ day: '2026-12-18', lines: [['p1', 1], ['p2', 1]] }),
      order({ day: '2026-12-18', lines: [['p1', 1], ['p2', 1], ['p3', 1]] }),
      order({ day: '2026-12-18', lines: [['p1', 1], ['p3', 1]], status: 'cancelled' }),
      order({ day: '2026-12-18', lines: [['p1', 1], ['p3', 1]], status: 'refunded' }),
      order({ day: '2026-12-18', lines: [['p1', 1], ['p3', 1]], status: 'pending_payment' }),
    ];
    const map = coPurchase(orders);
    expect(map.get('p1')).toEqual([
      { productId: 'p2', count: 2 },
      { productId: 'p3', count: 1 },
    ]);
    expect(topPairs(map, 1)).toEqual([{ a: 'p1', b: 'p2', count: 2 }]);
  });

  it('[補充][US-13.1][AC-1] exports each block as CSV with a BOM, integer money and formula-safe text', () => {
    const evil = { ...P[0]!, name: '=HYPERLINK("x")' };
    const orders = [order({ day: '2026-12-19', lines: [['p1', 1]] })];
    orders[0]!.items[0]!.name = evil.name;
    const r = computeReport(source({ orders }), 7, NOW);
    const csv = reportToCsv(r, 'products');
    expect(csv.startsWith('\uFEFF排名,商品,分類,份數,訂單數,營收\r\n')).toBe(true);
    expect(csv).toContain(`1,"'=HYPERLINK(""x"")",主菜,1,1,1280`);
    expect(reportToCsv(r, 'daily').split('\r\n')).toHaveLength(1 + 7 + 1);
    expect(reportToCsv(r, 'summary')).toContain('營收（實收）,1280');
    expect(parseSection('nope')).toBe('summary');
  });
});

describe('補充 US-13.4 today overview', () => {
  it('[補充][US-13.4][AC-1] lists only non-empty alerts, most urgent first, each linking to where to act', () => {
    const src = source({
      orders: [
        order({ day: '2026-12-19', lines: [['p1', 1]], status: 'pending_payment', expiresAt: '2026-12-19T05:00:00Z' }),
        order({ day: '2026-12-15', lines: [['p1', 1]], status: 'ready_for_pickup', pickupDueAt: '2026-12-19T15:59:00Z' }),
        order({ day: '2026-12-18', lines: [['p1', 1]], status: 'ready_for_pickup', pickupDueAt: '2026-12-23T15:59:00Z' }),
      ],
      lots: [lot('a', 'p1', '2026-12-22', 4), lot('b', 'p2', '2027-05-01', 1)],
      // 30.3 decides what is low (per-product safety stock) and what expires; the overview only counts.
      stockAlerts: [
        lotAlert(lot('a', 'p1', '2026-12-22', 4), 3),
        lotAlert(lot('x', 'p4', '2026-12-18', 2), -1),
        lotAlert(lot('c', 'p3', '2027-01-10', 5), 22), // 30 days out: on the report, not today's list
        stockAlert('p2', 1),
        stockAlert('p3', 0),
        stockAlert('p4', 4, 5),
      ],
      openChatFollowups: 2,
    });
    const alerts = todayAlerts(src, NOW);
    expect(alerts.map((a) => [a.key, a.count])).toEqual([
      ['pending', 1],
      ['due', 1],
      ['expired', 1],
      ['expiry', 1],
      ['low', 3],
      ['ready', 1],
      ['chat', 2],
    ]);
    expect(alerts.find((a) => a.key === 'low')).toMatchObject({ href: '/admin/alerts', detail: expect.stringContaining('1 項已售完') });
    expect(alerts[0]).toMatchObject({ tone: 'danger', href: '/admin/orders?status=pending_payment' });
  });

  it('[補充][US-13.4][AC-1] counts the same expiry and low-stock alerts as the 30.3 alerts page', async () => {
    resetMemoryStore();
    const src = await memoryRepo.getAnalyticsSource(new Date(Date.now() - 365 * 86_400_000).toISOString());
    const page = await memoryRepo.listStockAlerts();
    const n = (levels: string[]) => page.filter((a) => levels.includes(a.level)).length;
    const today = new Map(todayAlerts(src).map((a) => [a.key, a.count]));
    expect(today.get('low') ?? 0).toBe(n(['out', 'low']));
    expect(today.get('expiry') ?? 0).toBe(n(['d7']));
    expect(today.get('expired') ?? 0).toBe(n(['expired']));
  });

  it('[補充][US-13.4][AC-2] has nothing to show when there is nothing to do', () => {
    expect(todayAlerts(source({ products: [] }), NOW)).toEqual([]);
  });

  it('[補充][US-13.4][AC-3] keeps work that is already past its deadline on the list as urgent', () => {
    const lateRefund = { id: 'r1', orderId: 'o', orderNumber: 'N', source: 'return', returnId: null, amount: 640, dueAt: '2026-12-10T00:00:00Z', refundedAt: null, refundedBy: null, createdAt: '2026-11-25T00:00:00Z' } as Refund;
    const alerts = todayAlerts(
      source({
        orders: [
          // The hold ran out an hour ago and the pickup date was yesterday, but the scheduled jobs have not run yet.
          order({ day: '2026-12-18', lines: [['p1', 1]], status: 'pending_payment', expiresAt: '2026-12-19T03:00:00Z' }),
          order({ day: '2026-12-12', lines: [['p1', 1]], status: 'ready_for_pickup', pickupDueAt: '2026-12-18T15:59:00Z' }),
        ],
        refunds: [lateRefund, { ...lateRefund, id: 'r2', refundedAt: '2026-12-09T00:00:00Z' }],
      }),
      NOW,
    );
    expect(alerts.map((a) => [a.key, a.tone, a.count])).toEqual([
      ['pending', 'danger', 1],
      ['due', 'danger', 1],
      ['refunds', 'danger', 1],
    ]);
  });
});

describe('補充 US-13.5 business indicators', () => {
  it('[補充][US-13.5][AC-1] gives every indicator a target, sample size and source, and judges only big enough samples', () => {
    const few = computeReport(source({ orders: [order({ day: '2026-12-19', lines: [['p3', 1]], status: 'overdue' })] }), 7, NOW);
    const cards = kpiCards(few);
    expect(cards.every((c) => c.target && c.source && c.n >= 0)).toBe(true);
    expect(cards.find((c) => c.key === 'overdue')!.ok).toBeNull();

    const many = Array.from({ length: MIN_SAMPLE }, () => order({ day: '2026-12-18', lines: [['p1', 1]], status: 'overdue' }));
    const judged = kpiCards(computeReport(source({ orders: many }), 7, NOW));
    expect(judged.find((c) => c.key === 'overdue')).toMatchObject({ ok: false, display: '100%' });
    expect(judged.find((c) => c.key === 'aov')).toMatchObject({ ok: true });
  });

  it('[補充][US-13.5][AC-2] shows zeros and judges nothing when the period has no orders', () => {
    const cards = kpiCards(computeReport(source(), 7, NOW));
    expect(cards.every((c) => c.ok === null && c.n === 0)).toBe(true);
    expect(cards.find((c) => c.key === 'revenue')).toMatchObject({ display: 'NT$ 0', target: '和前一期比較' });
    expect(cards.find((c) => c.key === 'pickup')).toMatchObject({ display: '0%' });
    expect(cards.map((c) => c.display).join()).not.toMatch(/NaN|Infinity/);
  });

  it('[補充][US-13.5][AC-3] starts judging at exactly five orders, and meeting the target exactly counts as reached', () => {
    const cardsFor = (n: number) => {
      const orders = Array.from({ length: n }, () => order({ day: '2026-12-18', lines: [['p1', 1]], total: KPI_TARGETS.aov }));
      return kpiCards(computeReport(source({ orders }), 7, NOW));
    };
    expect(cardsFor(4).find((c) => c.key === 'aov')).toMatchObject({ value: 1200, n: 4, ok: null });
    expect(cardsFor(5).find((c) => c.key === 'aov')).toMatchObject({ value: 1200, n: 5, ok: true });
  });
});

describe('補充 US-13.6 operations simulation', () => {
  it('[補充][US-13.6][AC-1] works out monthly revenue, profit and break-even for three scenarios', () => {
    const out = simulate({ dailyOrders: 10, aov: 1000, costRate: 0.5, overdueRate: 0.1, pointsRate: 0.01, fixedMonthly: 90_000 });
    expect(out.revenue).toBe(300_000);
    expect(out.foodCost).toBe(150_000);
    expect(out.overdueLoss).toBe(9_000);
    expect(out.pointsCost).toBe(3_000);
    expect(out.net).toBe(300_000 - 150_000 - 9_000 - 3_000 - 90_000);
    expect(out.breakEvenDaily).toBe(Math.ceil((90_000 / 460 / 30) * 10) / 10);
    const base = DEFAULT_INPUT;
    const [low, mid, high] = (['low', 'base', 'high'] as const).map((k) => simulate(scenarioInput(base, k)).net);
    expect(low!).toBeLessThan(mid!);
    expect(mid!).toBeLessThan(high!);
  });

  it('[補充][US-13.6][AC-2] clamps impossible inputs and starts from real data only with enough orders', () => {
    expect(sanitize({ ...DEFAULT_INPUT, dailyOrders: -3, costRate: 2, aov: Number.NaN })).toMatchObject({ dailyOrders: 0, costRate: 1, aov: 0 });
    expect(simulate({ ...DEFAULT_INPUT, costRate: 1 }).breakEvenDaily).toBeNull();
    expect(baseFromActuals({ orders: 3, days: 30, aov: 999, overdueRate: 0 })).toEqual(DEFAULT_INPUT);
    expect(baseFromActuals({ orders: 300, days: 30, aov: 1500, overdueRate: 0.02 })).toMatchObject({ dailyOrders: 10, aov: 1500, overdueRate: 0.02 });
  });

  it('[補充][US-13.6][AC-3] with no orders the loss equals the fixed cost and every figure is still a number', () => {
    const out = simulate({ ...DEFAULT_INPUT, dailyOrders: 0 });
    expect(out).toMatchObject({ revenue: 0, grossProfit: 0, net: -DEFAULT_INPUT.fixedMonthly, margin: 0 });
    expect(out.breakEvenDaily).toBeGreaterThan(0);
    expect(Object.values(out).every((v) => Number.isFinite(v))).toBe(true);
  });

  it('[補充][US-13.6][AC-4] keeps the scenario multipliers inside the limits too', () => {
    const edge = { ...DEFAULT_INPUT, dailyOrders: 1000, aov: 100_000, overdueRate: 0.9 };
    expect(scenarioInput(edge, 'high')).toMatchObject({ dailyOrders: 1000, aov: 100_000 });
    expect(scenarioInput(edge, 'low')).toMatchObject({ dailyOrders: 750, aov: 95_000, overdueRate: 1 });
  });
});

describe('補充 US-13.7 AI business summary', () => {
  const report = () =>
    computeReport(
      source({ orders: [order({ day: '2026-12-19', lines: [['p1', 2]], memberId: '陳小美-0912345678', number: 'BM202612190001' })] }),
      7,
      NOW,
    );

  it('[補充][US-13.7][AC-1] falls back to rule-based advice when no Gemini key is set', async () => {
    vi.stubEnv('GEMINI_API_KEY', '');
    const fetchImpl = vi.fn();
    const s = await aiSummary(report(), fetchImpl as unknown as typeof fetch);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(s.engine).toBe('rules');
    expect(s.bullets.length).toBeGreaterThan(0);
    expect(ruleInsights(computeReport(source(), 7, NOW))[0]!.text).toContain('還沒有確認入帳');
  });

  it('[補充][US-13.7][AC-2] sends only aggregate numbers to Gemini and reads its bullets', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'test-key');
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '- 佛跳牆賣最好\n2. 補貨' }] } }] })));
    const s = await aiSummary(report(), fetchImpl as unknown as typeof fetch);
    expect(s).toEqual({ engine: 'gemini', bullets: ['佛跳牆賣最好', '補貨'] });
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('test-key');
    const sent = String(init.body);
    expect(sent).not.toMatch(/陳小美|0912345678|BM202612190001/);
    expect(JSON.stringify(promptFacts(report()))).not.toMatch(/0912345678/);
    expect(buildPrompt(report())).toContain('繁體中文');
  });

  it('[補充][US-13.7][AC-3] keeps working when Gemini fails or times out', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'test-key');
    const down = vi.fn(async () => new Response('busy', { status: 503 }));
    expect((await aiSummary(report(), down as unknown as typeof fetch)).engine).toBe('rules');
    const throws = vi.fn(async () => {
      throw new Error('timeout');
    });
    expect((await aiSummary(report(), throws as unknown as typeof fetch)).note).toContain('逾時');
    expect(parseBullets('1、A\n\n* B\n•C')).toEqual(['A', 'B', 'C']);
  });
});

describe('補充 US-13.8 system status and integrations', () => {
  it('[補充][US-13.8][AC-1] marks a connector on only when all its variables are set; reserved ones stay reserved', () => {
    const line = CONNECTORS.find((c) => c.key === 'line')!;
    const gemini = CONNECTORS.find((c) => c.key === 'gemini')!;
    const bank = CONNECTORS.find((c) => c.key === 'bank')!;
    expect(connectorState(line, {})).toBe('reserved');
    expect(connectorState(gemini, {})).toBe('off');
    expect(connectorState(gemini, { GEMINI_API_KEY: 'x' })).toBe('on');
    expect(connectorState(bank, { BANK_RECON_API_URL: 'x' })).toBe('reserved');
  });

  it('[補充][US-13.8][AC-2] the statistics API needs the exact bearer token and is closed without one', () => {
    expect(apiAuthorized('Bearer s3cret', 's3cret')).toBe(true);
    expect(apiAuthorized('Bearer s3cre', 's3cret')).toBe(false);
    expect(apiAuthorized('s3cret', 's3cret')).toBe(false);
    expect(apiAuthorized(null, 's3cret')).toBe(false);
    expect(apiAuthorized('Bearer ', undefined)).toBe(false);
  });

  it('[補充][US-13.8][AC-3] demo mode reads every status table and labels generated history as sample', async () => {
    resetMemoryStore();
    const stats = await memoryRepo.tableStats();
    expect(stats.every((s) => s.ok)).toBe(true);
    expect(stats.find((s) => s.table === 'products')!.rows).toBeGreaterThan(0);
    const src = await memoryRepo.getAnalyticsSource(new Date(Date.now() - 365 * 86_400_000).toISOString());
    expect(src.sample).toBe(true);
    expect(src.orders.length).toBeGreaterThan(100);
    const products = (await memoryRepo.listProducts()) as Product[];
    const a = demoHistory(products, NOW);
    expect(demoHistory(products, NOW)).toEqual(a);
    expect(a.orders.every((o) => o.createdAt <= NOW.toISOString() && o.createdAt >= new Date(NOW.getTime() - DEMO_DAYS * 86_400_000).toISOString())).toBe(true);
  });
});
