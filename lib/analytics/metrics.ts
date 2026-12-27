import type { Order, OrderStatus, Product } from '@/types/domain';
import type { AnalyticsDays, AnalyticsReport, AnalyticsReturn, AnalyticsSource, DailyPoint, LotAlert, ReportRange } from '@/types/analytics';
import { moneyShare, refundableWhenOverdue } from '@/lib/refunds/rules';

/**
 * 補充 US-13.1: every back-office figure is computed here, once, from raw rows.
 * Pure and deterministic (pass `now`), so the page, the CSV, the API and the tests agree.
 */

const DAY_MS = 86_400_000;
const TPE_MS = 8 * 3_600_000;

export const PERIODS: AnalyticsDays[] = [7, 30, 90];

/** Paid = the transfer was confirmed (spec 32.3); revenue only counts these. */
export const PAID: OrderStatus[] = ['ready_for_pickup', 'picked_up', 'returned', 'overdue', 'refunded'];
/** Paid orders whose pickup has been decided one way or the other. */
const SETTLED: OrderStatus[] = ['picked_up', 'returned', 'overdue', 'refunded'];

export const isPaid = (o: Pick<Order, 'status'>) => PAID.includes(o.status);

export function parseDays(raw: string | string[] | undefined): AnalyticsDays {
  const n = Number(Array.isArray(raw) ? raw[0] : raw);
  return (PERIODS as number[]).includes(n) ? (n as AnalyticsDays) : 30;
}

/** ISO instant → Taipei calendar day. */
export function tpeDay(iso: string | Date): string {
  const t = typeof iso === 'string' ? new Date(iso).getTime() : iso.getTime();
  return new Date(t + TPE_MS).toISOString().slice(0, 10);
}

function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

export function daysBetween(fromDay: string, toDay: string): number {
  return Math.round((Date.parse(`${toDay}T00:00:00Z`) - Date.parse(`${fromDay}T00:00:00Z`)) / DAY_MS);
}

/** The last `days` Taipei days, today included. */
export function periodOf(days: number, now: Date): { from: string; to: string } {
  const to = tpeDay(now);
  return { from: addDays(to, -(days - 1)), to };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Longest custom range, so one request cannot ask for years of rows. */
export const MAX_RANGE_DAYS = 366;

type Raw = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';
const validDay = (d: string) => DATE.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;

export function rangeOf(from: string, to: string, preset: AnalyticsDays | null = null): ReportRange {
  return { from, to, days: daysBetween(from, to) + 1, preset };
}

/**
 * 補充 US-13.1: a custom Taipei date range (?from=&to=) or a 7/30/90-day preset (?days=).
 * Reversed or too-long ranges are reported, not silently fixed, so the page can say so and skip the query.
 */
export function parseRange(raw: Raw, now = new Date()): { range: ReportRange; error: null } | { range: null; error: 'reversed' | 'too_long' } {
  const from = one(raw.from);
  const to = one(raw.to);
  if (validDay(from) && validDay(to)) {
    if (from > to) return { range: null, error: 'reversed' };
    if (daysBetween(from, to) + 1 > MAX_RANGE_DAYS) return { range: null, error: 'too_long' };
    return { range: rangeOf(from, to), error: null };
  }
  const days = parseDays(raw.days);
  const p = periodOf(days, now);
  return { range: rangeOf(p.from, p.to, days), error: null };
}

export interface NetLine {
  productId: string;
  name: string;
  category: string;
  qty: number;
  value: number;
}

export interface NetOrder {
  lines: NetLine[];
  paid: number;
  /** The four deductions below are what separates the line values from `paid`. */
  points: number;
  promotion: number;
  addon: number;
  coupon: number;
}

/**
 * 補充 US-13.1 AC-3: what an order is still worth after returns and refunds.
 * Returned units come off their line; an overdue order loses its refunded (non-frozen) lines;
 * a refunded order counts for nothing. Points, promotion, add-on and coupon are taken off pro rata,
 * each on its own, with the share rule the refunds use. A rounding remainder of a few NT$ goes to
 * the later ones, so line values minus the four deductions add up to the paid amount exactly.
 */
export function netOrder(o: Order, products: Map<string, Pick<Product, 'category' | 'storageType'>>, returned: Map<string, number>): NetOrder {
  if (o.status === 'refunded') return { lines: [], paid: 0, points: 0, promotion: 0, addon: 0, coupon: 0 };
  const lines: NetLine[] = [];
  for (const i of o.items) {
    const p = products.get(i.productId);
    let qty = i.qty - Math.min(i.qty, returned.get(i.productId) ?? 0);
    if (o.status === 'overdue' && refundableWhenOverdue(p?.storageType ?? 'frozen')) qty = 0;
    lines.push({ productId: i.productId, name: i.name, category: p?.category ?? '其他', qty, value: qty * i.unitPrice });
  }
  const kept = lines.reduce((s, l) => s + l.value, 0);
  const deducted = o.subtotal - kept;
  const paid = o.total - moneyShare(o.total, o.subtotal, deducted);
  let rest = kept - paid;
  const take = (amount: number): number => {
    const share = Math.min(rest, amount - moneyShare(amount, o.subtotal, deducted));
    rest -= share;
    return share;
  };
  const points = take(o.pointsUsed);
  const promotion = take(o.promotionDiscount);
  const addon = take(o.addonDiscount);
  const coupon = take(o.discount);
  return { lines: lines.filter((l) => l.qty > 0), paid, points, promotion, addon, coupon };
}

function returnedByOrder(returns: AnalyticsReturn[]): Map<string, Map<string, number>> {
  const out = new Map<string, Map<string, number>>();
  for (const r of returns) {
    const m = out.get(r.orderId) ?? new Map<string, number>();
    for (const i of r.items) m.set(i.productId, (m.get(i.productId) ?? 0) + i.qty);
    out.set(r.orderId, m);
  }
  return out;
}

const inRange = (iso: string, from: string, to: string) => {
  const d = tpeDay(iso);
  return d >= from && d <= to;
};

const ratio = (a: number, b: number) => (b > 0 ? a / b : 0);

export function computeReport(src: AnalyticsSource, period: AnalyticsDays | ReportRange, now = new Date()): AnalyticsReport {
  const range = typeof period === 'number' ? rangeOf(periodOf(period, now).from, periodOf(period, now).to, period) : period;
  const { from, to } = range;
  const days = range.days;
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, -(days - 1));

  const productById = new Map(src.products.map((p) => [p.id, p]));
  const returned = returnedByOrder(src.returns);
  const net = (o: Order) => netOrder(o, productById, returned.get(o.id) ?? new Map());

  const placed = src.orders.filter((o) => inRange(o.createdAt, from, to));
  const paid = placed.filter(isPaid);
  const netPaid = paid.map((o) => ({ o, n: net(o) }));
  const prevPaid = src.orders.filter((o) => isPaid(o) && inRange(o.createdAt, prevFrom, prevTo));

  // Revenue (net of returns, refunds, discounts and points) and its daily trend; every day present, zeros included.
  const total = netPaid.reduce((s, x) => s + x.n.paid, 0);
  const previousTotal = prevPaid.reduce((s, o) => s + net(o).paid, 0);
  const counted = netPaid.filter((x) => x.o.status !== 'refunded');
  const byDay = new Map<string, DailyPoint>();
  for (let i = 0; i < days; i++) {
    const day = addDays(from, i);
    byDay.set(day, { day, revenue: 0, orders: 0 });
  }
  for (const { o, n } of counted) {
    const p = byDay.get(tpeDay(o.createdAt));
    if (p) {
      p.revenue += n.paid;
      p.orders += 1;
    }
  }

  // By product and by category: units, value at the price paid, and how many orders.
  const lines = new Map<string, { name: string; category: string; qty: number; revenue: number; orders: number }>();
  for (const { n } of netPaid) {
    for (const l of n.lines) {
      const cur = lines.get(l.productId) ?? { name: l.name, category: l.category, qty: 0, revenue: 0, orders: 0 };
      cur.qty += l.qty;
      cur.revenue += l.value;
      cur.orders += 1;
      lines.set(l.productId, cur);
    }
  }
  const ranked = [...lines.entries()]
    .map(([productId, v]) => ({ productId, ...v }))
    .sort((a, b) => b.revenue - a.revenue || b.qty - a.qty || a.name.localeCompare(b.name, 'zh-Hant'));
  const lineRevenue = ranked.reduce((s, r) => s + r.revenue, 0);
  const catMap = new Map<string, { revenue: number; qty: number; orders: Set<string> }>();
  for (const { o, n } of netPaid) {
    for (const l of n.lines) {
      const c = catMap.get(l.category) ?? { revenue: 0, qty: 0, orders: new Set<string>() };
      c.revenue += l.value;
      c.qty += l.qty;
      c.orders.add(o.id);
      catMap.set(l.category, c);
    }
  }
  const categories = [...catMap.entries()]
    .map(([category, c]) => ({ category, revenue: c.revenue, qty: c.qty, orders: c.orders.size, share: ratio(c.revenue, lineRevenue) }))
    .sort((a, b) => b.revenue - a.revenue);
  const deducted = (key: 'points' | 'promotion' | 'addon' | 'coupon') => netPaid.reduce((s, x) => s + x.n[key], 0);

  // Customers: "new" means their first paid order ever falls inside the period.
  const firstPaid = new Map<string, string>();
  for (const o of src.orders) {
    if (!o.memberId || !isPaid(o)) continue;
    const d = tpeDay(o.createdAt);
    const cur = firstPaid.get(o.memberId);
    if (!cur || d < cur) firstPaid.set(o.memberId, d);
  }
  const perMember = new Map<string, number>();
  for (const o of paid) if (o.memberId) perMember.set(o.memberId, (perMember.get(o.memberId) ?? 0) + 1);
  const active = perMember.size;
  const newCustomers = [...perMember.keys()].filter((m) => (firstPaid.get(m) ?? '') >= from).length;
  const repeaters = [...perMember.values()].filter((n) => n >= 2).length;

  // Inventory: all locations, FEFO alerts within 30 days.
  const onHand = src.lots.reduce((s, l) => s + Math.max(0, l.qty), 0);
  const soldUnits = ranked.reduce((s, r) => s + r.qty, 0);
  // 30.3 lot alerts (expired and within 30 days), the same list as the 效期與庫存警示 page.
  const expiring: LotAlert[] = src.stockAlerts
    .filter((a) => a.lotId !== null && a.daysLeft !== null)
    .map((a) => ({
      lotId: a.lotId as string,
      productName: a.productName,
      lotNo: a.lotNo ?? '',
      expiresOn: a.expiresOn ?? '',
      qty: a.qty,
      daysLeft: a.daysLeft as number,
    }))
    .sort((a, b) => a.daysLeft - b.daysLeft || a.productName.localeCompare(b.productName, 'zh-Hant'));
  const stockByProduct = new Map<string, number>();
  for (const l of src.lots) stockByProduct.set(l.productId, (stockByProduct.get(l.productId) ?? 0) + Math.max(0, l.qty));
  const slow = src.products
    .filter((p) => p.isActive && (stockByProduct.get(p.id) ?? 0) > 0)
    .map((p) => ({ productId: p.id, name: p.name, onHand: stockByProduct.get(p.id) ?? 0, soldQty: lines.get(p.id)?.qty ?? 0 }))
    .filter((p) => p.soldQty <= Math.max(1, Math.round(days / 30)))
    .sort((a, b) => a.soldQty - b.soldQty || b.onHand - a.onHand)
    .slice(0, 5);

  // Operations.
  const settled = paid.filter((o) => SETTLED.includes(o.status));
  const returnedOrders = new Set(src.returns.filter((r) => inRange(r.createdAt, from, to)).map((r) => r.orderId));
  const pts = src.pointEntries.filter((p) => inRange(p.createdAt, from, to));
  const sumKind = (kinds: string[]) => Math.abs(pts.filter((p) => kinds.includes(p.kind)).reduce((s, p) => s + p.delta, 0));
  const openRefunds = src.refunds.filter((r) => r.refundedAt === null);

  return {
    days,
    preset: range.preset,
    from,
    to,
    sample: src.sample,
    revenue: {
      total,
      itemsValue: lineRevenue,
      pointsDeducted: deducted('points'),
      promotionDeducted: deducted('promotion'),
      addonDeducted: deducted('addon'),
      couponDeducted: deducted('coupon'),
      orders: counted.length,
      aov: counted.length ? Math.round(total / counted.length) : 0,
      previousTotal,
      change: previousTotal > 0 ? (total - previousTotal) / previousTotal : null,
      daily: [...byDay.values()],
    },
    top: ranked.slice(0, 10),
    products: ranked,
    categories,
    customers: {
      active,
      newCustomers,
      returning: active - newCustomers,
      repeatRate: ratio(repeaters, active),
      guestOrders: paid.filter((o) => !o.memberId).length,
    },
    inventory: {
      onHand,
      coverDays: soldUnits > 0 ? Math.round(onHand / (soldUnits / days)) : null,
      expiring,
      slow,
    },
    ops: {
      placed: placed.length,
      pickupRate: ratio(settled.filter((o) => o.status === 'picked_up' || o.status === 'returned').length, settled.length),
      overdueRate: ratio(settled.filter((o) => o.status === 'overdue' || o.status === 'refunded').length, settled.length),
      cancelRate: ratio(placed.filter((o) => o.status === 'cancelled').length, placed.length),
      returnRate: ratio(paid.filter((o) => returnedOrders.has(o.id) || o.status === 'returned').length, paid.length),
      pointsIssued: sumKind(['earn']),
      pointsRedeemed: sumKind(['redeem']),
      pointsExpired: sumKind(['expire']),
      refundsOpen: openRefunds.length,
      refundsOpenAmount: openRefunds.reduce((s, r) => s + r.amount, 0),
    },
  };
}

export const pct = (r: number) => `${Math.round(r * 100)}%`;

/** URL query that reproduces a range (for CSV links and the AI button). */
export function rangeQuery(r: Pick<ReportRange, 'from' | 'to' | 'preset'>): string {
  return r.preset ? `days=${r.preset}` : `from=${r.from}&to=${r.to}`;
}

export const RANGE_ERROR: Record<'reversed' | 'too_long', string> = {
  reversed: '開始日期晚於結束日期，請重新選擇；這次沒有查詢。',
  too_long: `區間最長 ${MAX_RANGE_DAYS} 天，請縮短後再查詢。`,
};
