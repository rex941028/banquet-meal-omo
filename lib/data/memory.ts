import 'server-only';
import { randomInt, randomUUID } from 'node:crypto';
import type {
  InventoryLot,
  Location,
  Member,
  Notification,
  Order,
  PointEntry,
  PointKind,
  Product,
  ProductWithStock,
  StockAdjustment,
} from '@/types/domain';
import type {
  CancelOrderResult,
  CommitResult,
  CreateOrderInput,
  CreateOrderResult,
  PaymentConfirmation,
  RedeemResult,
} from '@/types/contracts';
import { computeQuote, PAYMENT_HOLD_MINUTES, pointsEarnedFor } from '@/lib/orders/pricing';
import { isLabelComplete } from '@/lib/products/label';
import { consumeFifo, creditExpiry, dueCredits, refundExpiry, type OpenCredit } from '@/lib/points/rules';
import { DEMO_MEMBERS, SEED_LOCATIONS, SEED_PRODUCTS, seedLots } from './seed';
import { resolveStoreLocationId } from '@/lib/locations/resolve';
import type { AdminOrderRow, LabelUpdate, PickupQueueItem, Repo } from './repo';

interface Reservation {
  orderId: string;
  lotId: string;
  qty: number;
}

/** Lots that left the store with an order at pickup (order_lot_allocations). */
interface Allocation {
  orderId: string;
  productId: string;
  lotId: string;
  qty: number;
}

interface Store {
  allocations: Allocation[];
  products: Product[];
  locations: Location[];
  lots: InventoryLot[];
  reservations: Reservation[];
  members: Member[];
  orders: Order[];
  points: PointEntry[];
  notifications: Notification[];
  adjustments: StockAdjustment[];
  payments: Set<string>;
  orderSeq: number;
}

function createStore(): Store {
  return {
    allocations: [],
    products: structuredClone(SEED_PRODUCTS),
    locations: structuredClone(SEED_LOCATIONS),
    lots: seedLots(),
    reservations: [],
    members: structuredClone(DEMO_MEMBERS),
    orders: [],
    points: [seedCredit(DEMO_MEMBERS[0]!.id, 120, new Date(Date.now() - 1000 * 60 * 60 * 24 * 40))],
    notifications: [],
    adjustments: [],
    payments: new Set(),
    orderSeq: 0,
  };
}

function seedCredit(memberId: string, delta: number, earnedAt: Date): PointEntry {
  return {
    id: randomUUID(),
    memberId,
    orderId: null,
    delta,
    reason: '門市消費累點',
    kind: 'earn',
    createdAt: earnedAt.toISOString(),
    expiresAt: creditExpiry(earnedAt).toISOString(),
    remaining: delta,
    sourceExpiresAt: null,
  };
}

// One store per server process, kept across hot reloads in development.
const globalForStore = globalThis as unknown as { __bmoStore?: Store };
function db(): Store {
  globalForStore.__bmoStore ??= createStore();
  return globalForStore.__bmoStore;
}

/** Demo sign-in: returns the member for a phone, creating a customer on first login. */
export function demoUpsertMember(phone: string): Member {
  const s = db();
  let m = s.members.find((x) => x.phone === phone);
  if (!m) {
    m = { id: randomUUID(), phone, displayName: '', role: 'customer', points: 0 };
    s.members.push(m);
  }
  return clone(m);
}

/** Test helper: restore the seed state. */
export function resetMemoryStore(): void {
  globalForStore.__bmoStore = createStore();
}

const clone = <T>(v: T): T => structuredClone(v);

function reservedQty(s: Store, lotId: string): number {
  return s.reservations.filter((r) => r.lotId === lotId).reduce((sum, r) => sum + r.qty, 0);
}

function lotsAt(s: Store, productId: string, locationId: string): InventoryLot[] {
  return s.lots.filter((lot) => lot.productId === productId && lot.locationId === locationId);
}

function unreservedQty(s: Store, lot: InventoryLot): number {
  return lot.qty - reservedQty(s, lot.id);
}

function availableAt(s: Store, productId: string, locationId: string): number {
  return lotsAt(s, productId, locationId).reduce((sum, lot) => sum + unreservedQty(s, lot), 0);
}

function withStock(s: Store, p: Product): ProductWithStock {
  const byLoc: Record<string, number> = {};
  for (const loc of s.locations) byLoc[loc.id] = availableAt(s, p.id, loc.id);
  // Shoppers can only buy what sits in the pickup store.
  return { ...clone(p), available: byLoc[resolveStoreLocationId(s.locations)] ?? 0, availableByLocation: byLoc };
}

function allocateStock(s: Store, productId: string, locationId: string, quantity: number) {
  const lots = lotsAt(s, productId, locationId).sort((a, b) => a.expiresOn.localeCompare(b.expiresOn));
  const allocations: { lot: InventoryLot; qty: number }[] = [];
  let remaining = quantity;

  for (const lot of lots) {
    if (remaining === 0) break;
    const free = unreservedQty(s, lot);
    if (free <= 0) continue;
    const qty = Math.min(remaining, free);
    allocations.push({ lot, qty });
    remaining -= qty;
  }

  return allocations;
}

function nextOrderNumber(s: Store): string {
  s.orderSeq += 1;
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `BM${ymd}${String(s.orderSeq).padStart(4, '0')}`;
}

function uniquePickupToken(s: Store): string {
  for (;;) {
    const token = String(randomInt(0, 1_000_000)).padStart(6, '0');
    if (!s.orders.some((o) => o.pickupToken === token && o.status !== 'picked_up' && o.status !== 'cancelled')) return token;
  }
}

function openCredits(s: Store, memberId: string): (PointEntry & OpenCredit)[] {
  return s.points.filter(
    (p): p is PointEntry & OpenCredit => p.memberId === memberId && p.remaining !== null && p.remaining > 0 && p.expiresAt !== null,
  );
}

/** Mirrors _expire_member_points: credits past their expiry lapse in full, once. */
function expireMember(s: Store, memberId: string, now: Date): number {
  const m = s.members.find((x) => x.id === memberId);
  if (!m) return 0;
  let total = 0;
  for (const credit of dueCredits(openCredits(s, memberId), now)) {
    total += credit.remaining;
    s.points.unshift({
      id: randomUUID(),
      memberId,
      orderId: null,
      delta: -credit.remaining,
      reason: `點數到期（${credit.expiresAt.slice(0, 10)}）`,
      kind: 'expire',
      createdAt: now.toISOString(),
      expiresAt: null,
      remaining: null,
      sourceExpiresAt: null,
    });
    credit.remaining = 0;
  }
  m.points -= total;
  return total;
}

/** Mirrors _add_points: credits open an expiring balance, debits spend FIFO by expiry and never overdraw. */
function addPoints(
  s: Store,
  memberId: string,
  delta: number,
  reason: string,
  orderId: string | null,
  opts: { kind?: PointKind; expiresAt?: Date; now?: Date } = {},
): void {
  if (delta === 0) return;
  const m = s.members.find((x) => x.id === memberId);
  if (!m) return;
  const now = opts.now ?? new Date();
  expireMember(s, memberId, now);
  const base = { id: randomUUID(), memberId, orderId, delta, reason, createdAt: now.toISOString() };
  if (delta > 0) {
    s.points.unshift({
      ...base,
      kind: opts.kind ?? 'earn',
      expiresAt: (opts.expiresAt ?? creditExpiry(now)).toISOString(),
      remaining: delta,
      sourceExpiresAt: null,
    });
  } else {
    const credits = openCredits(s, memberId);
    const used = consumeFifo(credits, -delta);
    if (!used) throw new Error('POINTS_INSUFFICIENT');
    for (const take of used.takes) {
      const credit = credits.find((c) => c.id === take.id)!;
      credit.remaining -= take.qty;
    }
    s.points.unshift({ ...base, kind: opts.kind ?? 'redeem', expiresAt: null, remaining: null, sourceExpiresAt: used.latestExpiry });
  }
  m.points += delta;
}

/** Mirrors _refund_order_points: give back points an order spent, keeping the expiry rule. */
function refundOrderPoints(s: Store, order: Order, points: number, reason: string, now: Date): void {
  if (!order.memberId || points <= 0) return;
  const source = s.points
    .filter((p) => p.orderId === order.id && p.kind === 'redeem' && p.sourceExpiresAt)
    .map((p) => p.sourceExpiresAt!)
    .sort()
    .pop();
  addPoints(s, order.memberId, points, reason, order.id, { kind: 'refund', expiresAt: refundExpiry(source ?? null, now), now });
}

function release(s: Store, order: Order, now: Date): void {
  s.reservations = s.reservations.filter((r) => r.orderId !== order.id);
  order.status = 'cancelled';
  refundOrderPoints(s, order, order.pointsUsed, `訂單 ${order.number} 未付款，退回折抵點數`, now);
}

function sweepExpired(s: Store, now = new Date()): number {
  let n = 0;
  for (const o of s.orders) {
    if (o.status === 'pending_payment' && o.expiresAt && new Date(o.expiresAt) < now) {
      release(s, o, now);
      n += 1;
    }
  }
  return n;
}

function verifyAndRecordPayment(s: Store, c: PaymentConfirmation): CommitResult | { ok: true; order: Order; proceed: true } {
  const order = s.orders.find((o) => o.id === c.orderId);
  if (!order) return { ok: false, reason: 'NOT_FOUND' };
  if (s.payments.has(order.id)) return { ok: true, order: clone(order), alreadyProcessed: true };
  if (order.status !== 'pending_payment') return { ok: false, reason: 'NOT_PENDING' };
  if (order.total !== c.amount) return { ok: false, reason: 'AMOUNT_MISMATCH' };
  s.payments.add(order.id);
  return { ok: true, order, proceed: true };
}

/** Mirrors _deduct_order_reservations: deduct the reserved lots and remember which lots left the store. */
function consumeOrderReservations(s: Store, orderId: string): void {
  for (const r of s.reservations.filter((x) => x.orderId === orderId)) {
    const lot = s.lots.find((l) => l.id === r.lotId);
    if (!lot) continue;
    lot.qty -= r.qty;
    const existing = s.allocations.find((a) => a.orderId === orderId && a.lotId === lot.id);
    if (existing) existing.qty += r.qty;
    else s.allocations.push({ orderId, productId: lot.productId, lotId: lot.id, qty: r.qty });
  }
  s.reservations = s.reservations.filter((x) => x.orderId !== orderId);
}

function fulfillPaidOrder(s: Store, order: Order): void {
  order.expiresAt = null;
  order.status = 'ready_for_pickup';
  order.pickupToken = uniquePickupToken(s);
  if (order.memberId) {
    addPoints(s, order.memberId, pointsEarnedFor(order.total), `訂單 ${order.number} 累點`, order.id);
    s.notifications.unshift({
      id: randomUUID(),
      memberId: order.memberId,
      kind: 'ready_for_pickup',
      orderId: order.id,
      createdAt: new Date().toISOString(),
    });
  }
}

function resolvePickupOrder(s: Store, token: string, locationId: string): { result: RedeemResult; order?: Order } {
  const order = s.orders.find((o) => o.pickupToken === token.trim() && o.pickupLocationId === locationId);
  if (!order) return { result: { status: 'not_found' } };
  if (order.status === 'picked_up') return { result: { status: 'already', order: clone(order) } };
  if (order.status !== 'ready_for_pickup') return { result: { status: 'not_ready', order: clone(order) } };
  return { result: { status: 'ok', order: clone(order) }, order };
}

export const memoryRepo: Repo = {
  mode: 'memory',

  async listProducts(opts) {
    const s = db();
    sweepExpired(s);
    return s.products.filter((p) => opts?.includeInactive || p.isActive).map((p) => withStock(s, p));
  },

  async getProduct(slug) {
    const s = db();
    sweepExpired(s);
    const p = s.products.find((x) => x.slug === slug);
    return p ? withStock(s, p) : null;
  },

  async placeOrder(input: CreateOrderInput): Promise<CreateOrderResult> {
    const s = db();
    sweepExpired(s);
    const lines = input.lines.filter((l) => l.qty > 0);
    if (lines.length === 0) return { ok: false, code: 'EMPTY_CART', message: '購物車是空的' };
    const member = s.members.find((m) => m.id === input.memberId);
    if (!member) return { ok: false, code: 'PRODUCT_UNAVAILABLE', message: '請先登入' };

    expireMember(s, member.id, new Date());
    const locationId = resolveStoreLocationId(s.locations);
    const priced: { product: Product; qty: number }[] = [];
    for (const line of lines) {
      const product = s.products.find((p) => p.slug === line.slug);
      if (!product || !product.isActive || product.status !== 'ready') {
        return { ok: false, code: 'PRODUCT_UNAVAILABLE', message: '有商品已下架，請回購物車確認', slug: line.slug };
      }
      const remaining = availableAt(s, product.id, locationId);
      if (remaining < line.qty) {
        return {
          ok: false,
          code: 'OUT_OF_STOCK',
          message: `${product.name}門市庫存不足，目前剩 ${remaining} 份`,
          slug: product.slug,
          remaining,
        };
      }
      priced.push({ product, qty: line.qty });
    }

    const quote = computeQuote({
      lines: priced.map((p) => ({ unitPrice: p.product.price, qty: p.qty })),
      pointsBalance: member.points,
      usePoints: input.usePoints,
    });

    const id = randomUUID();
    for (const { product, qty } of priced) {
      for (const allocation of allocateStock(s, product.id, locationId, qty)) {
        s.reservations.push({ orderId: id, lotId: allocation.lot.id, qty: allocation.qty });
      }
    }

    const now = new Date();
    const order: Order = {
      id,
      number: nextOrderNumber(s),
      memberId: member.id,
      status: 'pending_payment',
      paymentMethod: 'transfer',
      subtotal: quote.subtotal,
      pointsUsed: quote.pointsUsed,
      total: quote.total,
      pickupLocationId: locationId,
      pickupToken: null,
      pickedUpAt: null,
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + PAYMENT_HOLD_MINUTES * 60_000).toISOString(),
      items: priced.map(({ product, qty }) => ({ productId: product.id, name: product.name, qty, unitPrice: product.price })),
    };
    s.orders.unshift(order);
    if (quote.pointsUsed > 0) addPoints(s, member.id, -quote.pointsUsed, `訂單 ${order.number} 折抵`, order.id, { kind: 'redeem' });
    return { ok: true, order: clone(order) };
  },

  async getOrder(id) {
    const s = db();
    sweepExpired(s);
    const o = s.orders.find((x) => x.id === id);
    return o ? clone(o) : null;
  },

  async confirmPayment(c: PaymentConfirmation): Promise<CommitResult> {
    const s = db();
    const staff = s.members.find((m) => m.id === c.staffId);
    // Mirrors confirm_payment: only store staff and admins may confirm a transfer.
    if (!staff || staff.role === 'customer') throw new Error('forbidden');
    const verified = verifyAndRecordPayment(s, c);
    if (!('proceed' in verified)) return verified;
    // Stock stays reserved until pickup; redeemPickup deducts it.
    fulfillPaidOrder(s, verified.order);
    return { ok: true, order: clone(verified.order), alreadyProcessed: false };
  },

  async releaseExpired(now) {
    return sweepExpired(db(), now);
  },

  async cancelOrder(orderId, memberId): Promise<CancelOrderResult> {
    const s = db();
    const order = s.orders.find((o) => o.id === orderId && o.memberId === memberId);
    if (!order) return { ok: false, reason: 'NOT_FOUND' };
    if (order.status === 'cancelled') return { ok: true, alreadyCancelled: true };
    if (order.status !== 'pending_payment') return { ok: false, reason: 'NOT_PENDING' };
    s.reservations = s.reservations.filter((r) => r.orderId !== order.id);
    order.status = 'cancelled';
    refundOrderPoints(s, order, order.pointsUsed, `訂單 ${order.number} 取消，退回折抵點數`, new Date());
    return { ok: true, alreadyCancelled: false };
  },

  async findMemberByPhone(phone) {
    const m = db().members.find((x) => x.phone === phone);
    return m ? clone(m) : null;
  },

  async getMember(id) {
    const m = db().members.find((x) => x.id === id);
    return m ? clone(m) : null;
  },

  async listMemberOrders(memberId) {
    const s = db();
    sweepExpired(s);
    return clone(s.orders.filter((o) => o.memberId === memberId));
  },

  async listPointEntries(memberId) {
    const s = db();
    expireMember(s, memberId, new Date());
    return clone(s.points.filter((p) => p.memberId === memberId));
  },

  async expirePoints(now = new Date()) {
    const s = db();
    return s.members.reduce((sum, m) => sum + expireMember(s, m.id, now), 0);
  },

  async listNotifications(memberId) {
    return clone(db().notifications.filter((n) => n.memberId === memberId));
  },

  async listPickupQueue(locationId): Promise<PickupQueueItem[]> {
    const s = db();
    const today = new Date().toDateString();
    return s.orders
      .filter(
        (o) =>
          o.pickupLocationId === locationId &&
          (o.status === 'ready_for_pickup' || (o.status === 'picked_up' && o.pickedUpAt && new Date(o.pickedUpAt).toDateString() === today)),
      )
      .map((o) => ({ order: clone(o), customerName: s.members.find((m) => m.id === o.memberId)?.displayName ?? '訪客' }));
  },

  async lookupPickup(token, locationId): Promise<RedeemResult> {
    return resolvePickupOrder(db(), token, locationId).result;
  },

  async redeemPickup(token, locationId): Promise<RedeemResult> {
    const s = db();
    const resolved = resolvePickupOrder(s, token, locationId);
    if (!resolved.order) return resolved.result;
    consumeOrderReservations(s, resolved.order.id);
    resolved.order.status = 'picked_up';
    resolved.order.pickedUpAt = new Date().toISOString();
    return { status: 'ok', order: clone(resolved.order) };
  },

  async listLocations() {
    return clone(db().locations);
  },

  async listLots() {
    const s = db();
    return s.lots
      .map((l) => ({
        ...clone(l),
        productName: s.products.find((p) => p.id === l.productId)?.name ?? '',
        locationName: s.locations.find((x) => x.id === l.locationId)?.name ?? '',
      }))
      .sort((a, b) => a.productName.localeCompare(b.productName, 'zh-Hant') || a.expiresOn.localeCompare(b.expiresOn));
  },

  async listAdjustments() {
    return clone(db().adjustments);
  },

  async adjustStock(lotId, delta, reason, actorId) {
    const s = db();
    const lot = s.lots.find((l) => l.id === lotId);
    if (!lot) return { ok: false, message: '找不到此批號' };
    if (!Number.isInteger(delta) || delta === 0) return { ok: false, message: '數量需為不等於 0 的整數' };
    if (lot.qty + delta < reservedQty(s, lot.id)) return { ok: false, message: '調整後會少於已保留給訂單的數量' };
    lot.qty += delta;
    const actor = s.members.find((m) => m.id === actorId)?.displayName ?? '管理者';
    s.adjustments.unshift({ id: randomUUID(), lotId, delta, reason, actor, createdAt: new Date().toISOString() });
    return { ok: true };
  },

  async updateProduct(slug, u: LabelUpdate) {
    const s = db();
    const p = s.products.find((x) => x.slug === slug);
    if (!p) throw new Error('Product not found');
    Object.assign(p, u);
    p.status = isLabelComplete(p) ? 'ready' : 'draft';
    if (p.status === 'draft') p.isActive = false;
    return clone(p);
  },

  async setProductActive(slug, active) {
    const p = db().products.find((x) => x.slug === slug);
    if (!p) return { ok: false, message: '找不到商品' };
    if (active && !isLabelComplete(p)) return { ok: false, message: '食品標示未填完，無法上架' };
    p.isActive = active;
    return { ok: true };
  },

  async listAllOrders(): Promise<AdminOrderRow[]> {
    const s = db();
    sweepExpired(s);
    return s.orders.map((o) => ({ order: clone(o), customerName: s.members.find((m) => m.id === o.memberId)?.displayName ?? '會員' }));
  },
};
