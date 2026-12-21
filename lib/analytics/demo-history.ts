import type { Order, OrderStatus, PointEntry, Product } from '@/types/domain';
import { MEMBER_INVOICE } from '@/lib/orders/invoice';
import type { AnalyticsReturn } from '@/types/analytics';

/**
 * Demo mode only: 120 days of generated sample orders so the analytics pages have something
 * to show. Deterministic (fixed seed, relative to `now`), never written to any store, and the
 * page labels it 示範資料 — the same idea as the Innovation-Design 模擬資料 banners.
 */

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DAY_MS = 86_400_000;
export const DEMO_DAYS = 120;
const MEMBERS = 90;

export interface DemoHistory {
  orders: Order[];
  pointEntries: PointEntry[];
  returns: AnalyticsReturn[];
}

export function demoHistory(products: Product[], now = new Date()): DemoHistory {
  const rand = rng(20261219);
  const sellable = products.filter((p) => p.isActive);
  if (!sellable.length) return { orders: [], pointEntries: [], returns: [] };
  // A few dishes sell far better than the rest, like a real menu.
  const weights = sellable.map((_, i) => 1 / (1 + i * 0.35) + (i % 4 === 0 ? 0.6 : 0));
  const wSum = weights.reduce((s, w) => s + w, 0);
  const pick = (): Product => {
    let x = rand() * wSum;
    for (let i = 0; i < sellable.length; i++) {
      x -= weights[i] ?? 0;
      if (x <= 0) return sellable[i] as Product;
    }
    return sellable[sellable.length - 1] as Product;
  };
  const memberId = (n: number) => `demo-member-${String(n).padStart(3, '0')}`;

  const orders: Order[] = [];
  const pointEntries: PointEntry[] = [];
  const returns: AnalyticsReturn[] = [];
  // Taipei midnight today.
  const todayStart = Math.floor((now.getTime() + 8 * 3_600_000) / DAY_MS) * DAY_MS - 8 * 3_600_000;
  let seq = 0;

  for (let back = DEMO_DAYS - 1; back >= 0; back--) {
    const dayStart = todayStart - back * DAY_MS;
    const weekday = new Date(dayStart + 8 * 3_600_000).getUTCDay();
    const weekend = weekday === 0 || weekday === 6;
    const trend = 1 + (DEMO_DAYS - back) / DEMO_DAYS / 2; // grows ~50% over the period
    const count = Math.round((3 + rand() * 4) * trend * (weekend ? 1.5 : 1));
    for (let k = 0; k < count; k++) {
      const created = dayStart + (10 + rand() * 11) * 3_600_000; // 10:00–21:00 Taipei
      if (created > now.getTime()) continue;
      seq += 1;
      const id = `demo-order-${seq}`;
      const lines = 1 + Math.floor(rand() * 3);
      const items = new Map<string, { productId: string; name: string; qty: number; unitPrice: number }>();
      for (let l = 0; l < lines; l++) {
        const p = pick();
        const cur = items.get(p.id) ?? { productId: p.id, name: p.name, qty: 0, unitPrice: p.price };
        cur.qty += rand() < 0.2 ? 2 : 1;
        items.set(p.id, cur);
      }
      const subtotal = [...items.values()].reduce((s, i) => s + i.qty * i.unitPrice, 0);
      // Repeat buyers come from a small pool; ~10% of orders are guests.
      // The member base grows over the period, so new customers keep appearing.
      const pool = Math.max(8, Math.round(MEMBERS * ((DEMO_DAYS - back) / DEMO_DAYS)));
      const member = rand() < 0.1 ? null : memberId(1 + Math.floor(Math.pow(rand(), 1.6) * pool));
      const pointsUsed = member && rand() < 0.15 ? Math.min(Math.floor(subtotal * 0.2), 50 + Math.floor(rand() * 150)) : 0;
      const age = (now.getTime() - created) / DAY_MS;
      const r = rand();
      let status: OrderStatus;
      if (age < 1) status = r < 0.45 ? 'pending_payment' : r < 0.95 ? 'ready_for_pickup' : 'cancelled';
      else if (age < 5) status = r < 0.08 ? 'cancelled' : r < 0.45 ? 'ready_for_pickup' : 'picked_up';
      else status = r < 0.07 ? 'cancelled' : r < 0.11 ? 'overdue' : r < 0.13 ? 'returned' : 'picked_up';
      const createdAt = new Date(created).toISOString();
      orders.push({
        id,
        number: `DEMO${String(seq).padStart(6, '0')}`,
        memberId: member,
        status,
        paymentMethod: 'transfer',
        subtotal,
        pointsUsed,
        promotionTitle: null,
        promotionDiscount: 0,
        gifts: [],
        addonDiscount: 0,
        discount: 0,
        total: subtotal - pointsUsed,
        pickupLocationId: null,
        pickupToken: null,
        pickedUpAt: status === 'picked_up' || status === 'returned' ? new Date(created + (1 + rand() * 3) * DAY_MS).toISOString() : null,
        pickupDueAt: status === 'pending_payment' || status === 'cancelled' ? null : new Date(created + 5 * DAY_MS).toISOString(),
        createdAt,
        invoice: MEMBER_INVOICE,
        pickupSlot: null,
        expiresAt: status === 'pending_payment' ? new Date(created + DAY_MS).toISOString() : null,
        items: [...items.values()],
      });
      if (member && status !== 'pending_payment' && status !== 'cancelled') {
        const earned = Math.floor((subtotal - pointsUsed) / 100);
        const base = { memberId: member, orderId: id, createdAt, expiresAt: null, remaining: null, sourceExpiresAt: null };
        if (earned) pointEntries.push({ ...base, id: `${id}-earn`, delta: earned, reason: '消費回饋', kind: 'earn' });
        if (pointsUsed) pointEntries.push({ ...base, id: `${id}-redeem`, delta: -pointsUsed, reason: '點數折抵', kind: 'redeem' });
      }
      const first = [...items.values()][0];
      if (status === 'returned' && first) {
        returns.push({ id: `${id}-ret`, orderId: id, createdAt: new Date(created + 3 * DAY_MS).toISOString(), items: [{ productId: first.productId, qty: 1 }] });
      }
    }
  }
  return { orders, pointEntries, returns };
}
