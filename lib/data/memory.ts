import 'server-only';
import { randomInt, randomUUID } from 'node:crypto';
import type {
  BanquetEvent,
  InventoryLot,
  Location,
  LotTrace,
  Member,
  Notification,
  Order,
  OrderStatus,
  PickupSlot,
  PointEntry,
  Product,
  ProductReview,
  ProductWithStock,
  ReviewSummary,
  StockAdjustment,
  Voucher,
} from '@/types/domain';
import type { AvailableLotOption, CartLine, CommitResult, CreateOrderInput, CreateOrderResult, PaymentNotification, RedeemResult } from '@/types/contracts';
import { computeQuote, PAYMENT_HOLD_MINUTES, pointsEarnedFor } from '@/lib/orders/pricing';
import { eventDiscount } from '@/lib/events/rules';
import { evaluatePublishReadiness, isLabelComplete } from '@/lib/products/label';
import { isReviewableStatus, maskAuthorName } from '@/lib/reviews/mask';
import { extractVoucherDigits, isTransferOverdue, normalizeVoucherCode } from '@/lib/vouchers/rules';
import { DEMO_MEMBERS, SEED_LOCATIONS, SEED_PRODUCTS, seedEvents, seedHistoricalOrders, seedLots, seedPickupSlots, seedReviews } from './seed';
import { resolveFulfillmentLocationId } from '@/lib/locations/resolve';
import {
  NEXT_STATUS,
  type AdminOrderRow,
  type CreateLotInput,
  type CreateProductInput,
  type EventStats,
  type LabelUpdate,
  type PickupQueueItem,
  type PosSaleResult,
  type Repo,
} from './repo';

interface Reservation {
  orderId: string;
  lotId: string;
  qty: number;
}

interface Store {
  products: Product[];
  locations: Location[];
  pickupSlots: PickupSlot[];
  lots: InventoryLot[];
  reservations: Reservation[];
  events: BanquetEvent[];
  members: Member[];
  orders: Order[];
  vouchers: Voucher[];
  reviews: ProductReview[];
  points: PointEntry[];
  notifications: Notification[];
  adjustments: StockAdjustment[];
  payments: Set<string>;
  orderSeq: number;
}

function createStore(): Store {
  return {
    products: structuredClone(SEED_PRODUCTS),
    locations: structuredClone(SEED_LOCATIONS),
    pickupSlots: seedPickupSlots(),
    lots: seedLots(),
    reservations: [],
    events: seedEvents(),
    members: structuredClone(DEMO_MEMBERS),
    orders: seedHistoricalOrders(),
    vouchers: [],
    reviews: seedReviews(),
    points: [
      {
        id: randomUUID(),
        memberId: DEMO_MEMBERS[0]!.id,
        orderId: null,
        delta: 120,
        reason: '門市消費累點',
        createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 40).toISOString(),
      },
    ],
    notifications: [],
    adjustments: [],
    payments: new Set(),
    orderSeq: 10,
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

/** Test helper: insert an inventory lot directly into the demo store. */
export function addMemoryLot(lot: InventoryLot): void {
  db().lots.push(structuredClone(lot));
}

const clone = <T>(v: T): T => structuredClone(v);

function todayTaipeiDate(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function normalizeLines(lines: CartLine[]): CartLine[] {
  const merged = new Map<string, number>();
  for (const line of lines) {
    if (!line.slug || !Number.isInteger(line.qty) || line.qty <= 0) continue;
    merged.set(line.slug, (merged.get(line.slug) ?? 0) + line.qty);
  }
  return Array.from(merged.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([slug, qty]) => ({ slug, qty }));
}

function reservedQty(s: Store, lotId: string): number {
  return s.reservations.filter((r) => r.lotId === lotId).reduce((sum, r) => sum + r.qty, 0);
}

function sellableLotsAt(s: Store, productId: string, locationId: string, now = new Date()): InventoryLot[] {
  const today = todayTaipeiDate(now);
  return s.lots.filter((lot) => lot.productId === productId && lot.locationId === locationId && lot.expiresOn >= today);
}

function unreservedQty(s: Store, lot: InventoryLot): number {
  return lot.qty - reservedQty(s, lot.id);
}

function availableAt(s: Store, productId: string, locationId: string): number {
  return sellableLotsAt(s, productId, locationId).reduce((sum, lot) => sum + unreservedQty(s, lot), 0);
}

function withStock(s: Store, p: Product): ProductWithStock {
  const byLoc: Record<string, number> = {};
  for (const loc of s.locations) byLoc[loc.id] = availableAt(s, p.id, loc.id);
  return { ...clone(p), available: Object.values(byLoc).reduce((a, b) => a + b, 0), availableByLocation: byLoc };
}

function allocateStock(s: Store, productId: string, locationId: string, quantity: number) {
  const lots = sellableLotsAt(s, productId, locationId).sort((a, b) => a.expiresOn.localeCompare(b.expiresOn));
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

function nextOrderNumber(s: Store, prefix = ''): string {
  s.orderSeq += 1;
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `BM${ymd}${prefix}${String(s.orderSeq).padStart(4, '0')}`;
}

function uniquePickupToken(s: Store): string {
  for (;;) {
    const token = String(randomInt(0, 1_000_000)).padStart(6, '0');
    if (!s.orders.some((o) => o.pickupToken === token && o.status === 'ready_for_pickup')) return token;
  }
}

function addPoints(s: Store, memberId: string, delta: number, reason: string, orderId: string | null): void {
  if (delta === 0) return;
  const m = s.members.find((x) => x.id === memberId);
  if (!m) return;
  m.points += delta;
  s.points.unshift({ id: randomUUID(), memberId, orderId, delta, reason, createdAt: new Date().toISOString() });
}

function releaseSlotForOrder(s: Store, order: Order): void {
  if (!order.pickupSlotId) return;
  const slot = s.pickupSlots.find((x) => x.id === order.pickupSlotId);
  if (slot) slot.reserved = Math.max(0, slot.reserved - 1);
}

function release(s: Store, order: Order): void {
  s.reservations = s.reservations.filter((r) => r.orderId !== order.id);
  releaseSlotForOrder(s, order);
  if (order.memberId && order.pointsUsed > 0) addPoints(s, order.memberId, order.pointsUsed, `訂單 ${order.number} 未付款，退回折抵點數`, order.id);
  order.status = 'cancelled';
}

function sweepExpired(s: Store, now = new Date()): number {
  let n = 0;
  for (const o of s.orders) {
    if (o.status === 'pending_payment' && o.paymentMethod !== 'bank_transfer' && o.expiresAt && new Date(o.expiresAt) < now) {
      release(s, o);
      n += 1;
    }
  }
  return n;
}

function verifyAndRecordPayment(s: Store, n: PaymentNotification): CommitResult | { ok: true; order: Order; proceed: true } {
  const order = s.orders.find((o) => o.number === n.merchantTradeNo);
  if (!order) return { ok: false, reason: 'NOT_FOUND' };
  if (s.payments.has(n.merchantTradeNo)) return { ok: true, order: clone(order), alreadyProcessed: true };
  if (order.status !== 'pending_payment') return { ok: false, reason: 'NOT_PENDING' };
  if (order.total !== n.tradeAmount) return { ok: false, reason: 'AMOUNT_MISMATCH' };
  s.payments.add(n.merchantTradeNo);
  return { ok: true, order, proceed: true };
}

function consumeOrderReservations(s: Store, orderId: string): void {
  for (const r of s.reservations.filter((x) => x.orderId === orderId)) {
    const lot = s.lots.find((l) => l.id === r.lotId);
    if (lot) lot.qty -= r.qty;
  }
  s.reservations = s.reservations.filter((x) => x.orderId !== orderId);
}

function fulfillPaidOrder(s: Store, order: Order): void {
  order.expiresAt = null;
  if (order.fulfillment === 'pickup') {
    order.status = 'ready_for_pickup';
    order.pickupToken = uniquePickupToken(s);
    if (
      order.memberId &&
      !s.vouchers.some((v) => v.orderId === order.id && v.kind === 'pickup' && (v.status === 'active' || v.status === 'used'))
    ) {
      s.vouchers.unshift({
        id: randomUUID(),
        code: `PK-${order.pickupToken}`,
        kind: 'pickup',
        status: 'active',
        memberId: order.memberId,
        orderId: order.id,
        locationId: order.pickupLocationId,
        slotLabel: order.pickupSlotLabel ?? '門市營業時間內',
        title: `自取取貨憑證・${order.number}`,
        rules: '請於有效期限內至指定門市出示本憑證 QR，由門市人員完成 −18°C 溫控與批號核銷後領取。',
        validUntil: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        issuedAt: new Date().toISOString(),
        usedAt: null,
        usedBy: null,
        boundLotNo: null,
        temperatureChecked: false,
        failureReason: null,
      });
    }
  } else {
    order.status = 'paid';
  }
  if (order.memberId) {
    addPoints(s, order.memberId, pointsEarnedFor(order.total), `訂單 ${order.number} 累點`, order.id);
    s.notifications.unshift({
      id: randomUUID(),
      memberId: order.memberId,
      kind: order.fulfillment === 'pickup' ? 'ready_for_pickup' : 'order_paid',
      orderId: order.id,
      createdAt: new Date().toISOString(),
      readAt: null,
    });
  }
}

function resolveAvailableLotsForOrder(s: Store, order: Order, locationId: string): AvailableLotOption[] {
  const today = todayTaipeiDate();
  const productIds = new Set(order.items.map((i) => i.productId));
  return s.lots
    .filter((l) => l.locationId === locationId && productIds.has(l.productId) && l.qty > 0 && l.expiresOn >= today)
    .sort((a, b) => a.expiresOn.localeCompare(b.expiresOn))
    .map((l) => ({ lotNo: l.lotNo, expiresOn: l.expiresOn, qty: l.qty }));
}

function resolvePickupTarget(
  s: Store,
  rawToken: string,
  locationId: string,
): { result: RedeemResult; order?: Order; voucher?: Voucher } {
  const norm = normalizeVoucherCode(rawToken);
  const digits = extractVoucherDigits(rawToken);
  const isPickupCode = norm !== null && /^(PK-?)?\d{6}$/.test(norm);
  const voucher = norm
    ? isPickupCode
      ? s.vouchers.find((v) => v.code === norm || v.code === `PK-${digits}`)
      : s.vouchers.find((v) => v.code === norm)
    : undefined;
  const order = voucher?.orderId
    ? s.orders.find((o) => o.id === voucher.orderId)
    : !voucher && isPickupCode
      ? s.orders.find((o) => o.pickupToken === digits)
      : undefined;

  if (!order) return { result: { status: 'not_found' } };
  if (order.pickupLocationId !== locationId) {
    return { result: { status: 'wrong_store', order: clone(order), voucher: voucher ? clone(voucher) : null } };
  }
  if (order.status === 'picked_up' || voucher?.status === 'used') {
    return { result: { status: 'already', order: clone(order), voucher: voucher ? clone(voucher) : null } };
  }
  if (order.status !== 'ready_for_pickup') {
    return { result: { status: 'not_ready', order: clone(order) } };
  }
  if (voucher && (voucher.status === 'expired' || voucher.status === 'void' || new Date(voucher.validUntil) < new Date())) {
    return { result: { status: 'expired', order: clone(order), voucher: voucher ? clone(voucher) : null } };
  }
  return {
    result: {
      status: 'ok',
      order: clone(order),
      voucher: voucher ? clone(voucher) : null,
      availableLots: resolveAvailableLotsForOrder(s, order, locationId),
    },
    order,
    voucher,
  };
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

  async getEvent(id) {
    const e = db().events.find((x) => x.id === id);
    return e ? clone(e) : null;
  },

  async placeOrder(input: CreateOrderInput): Promise<CreateOrderResult> {
    const s = db();
    sweepExpired(s);
    const lines = normalizeLines(input.lines);
    if (lines.length === 0) return { ok: false, code: 'EMPTY_CART', message: '購物車是空的' };
    if (input.fulfillment === 'delivery' && !input.shippingAddress) {
      return { ok: false, code: 'ADDRESS_REQUIRED', message: '請填寫收件地址' };
    }
    const member = s.members.find((m) => m.id === input.memberId);
    if (!member) return { ok: false, code: 'PRODUCT_UNAVAILABLE', message: '請先登入' };

    const locationId = resolveFulfillmentLocationId(input.fulfillment, s.locations);
    let selectedSlot: PickupSlot | undefined;
    if (input.fulfillment === 'pickup' && input.pickupSlotId) {
      selectedSlot = s.pickupSlots.find((sl) => sl.id === input.pickupSlotId);
      if (!selectedSlot || selectedSlot.locationId !== locationId || !selectedSlot.isOpen || selectedSlot.reserved >= selectedSlot.capacity) {
        return { ok: false, code: 'SLOT_FULL', message: '此時段自取名額已滿，請改選其他時段' };
      }
    }

    const priced: { product: Product; qty: number }[] = [];
    for (const line of lines) {
      const product = s.products.find((p) => p.slug === line.slug);
      if (!product || !product.isActive || product.status !== 'ready') {
        return { ok: false, code: 'PRODUCT_UNAVAILABLE', message: '有商品已下架，請回購物車確認', slug: line.slug };
      }
      const remaining = availableAt(s, product.id, locationId);
      if (remaining < line.qty) {
        const where = input.fulfillment === 'pickup' ? '門市自取' : '冷凍宅配';
        return {
          ok: false,
          code: 'OUT_OF_STOCK',
          message: `${product.name}${where}庫存不足，目前剩 ${remaining} 份`,
          slug: product.slug,
          remaining,
        };
      }
      priced.push({ product, qty: line.qty });
    }

    const event = input.eventId ? (s.events.find((e) => e.id === input.eventId) ?? null) : null;
    const quote = computeQuote({
      lines: priced.map((p) => ({ unitPrice: p.product.price, qty: p.qty })),
      fulfillment: input.fulfillment,
      eventDiscount: eventDiscount(event),
      pointsBalance: member.points,
      usePoints: input.usePoints,
    });

    const id = randomUUID();
    if (selectedSlot) selectedSlot.reserved += 1;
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
      channel: event ? 'qr' : input.channel,
      eventId: event?.id ?? null,
      fulfillment: input.fulfillment,
      status: 'pending_payment',
      paymentMethod: input.paymentMethod,
      subtotal: quote.subtotal,
      shippingFee: quote.shippingFee,
      discount: quote.discount,
      pointsUsed: quote.pointsUsed,
      total: quote.total,
      pickupLocationId: input.fulfillment === 'pickup' ? locationId : null,
      pickupSlotId: input.fulfillment === 'pickup' ? (selectedSlot?.id ?? null) : null,
      pickupSlotLabel: input.fulfillment === 'pickup' ? (selectedSlot?.label ?? null) : null,
      pickupToken: null,
      pickedUpAt: null,
      shippingAddress: input.shippingAddress,
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + PAYMENT_HOLD_MINUTES[input.paymentMethod] * 60_000).toISOString(),
      items: priced.map(({ product, qty }) => ({ productId: product.id, name: product.name, qty, unitPrice: product.price })),
    };
    s.orders.unshift(order);
    if (quote.pointsUsed > 0) addPoints(s, member.id, -quote.pointsUsed, `訂單 ${order.number} 折抵`, order.id);
    return { ok: true, order: clone(order) };
  },

  async getOrder(id) {
    const s = db();
    sweepExpired(s);
    const o = s.orders.find((x) => x.id === id);
    return o ? clone(o) : null;
  },

  async getOrderByTradeNo(no) {
    const o = db().orders.find((x) => x.number === no);
    return o ? clone(o) : null;
  },

  async commitPayment(n: PaymentNotification): Promise<CommitResult> {
    const s = db();
    const verified = verifyAndRecordPayment(s, n);
    if (!('proceed' in verified)) return verified;
    consumeOrderReservations(s, verified.order.id);
    fulfillPaidOrder(s, verified.order);
    return { ok: true, order: clone(verified.order), alreadyProcessed: false };
  },

  async failPayment(no) {
    const s = db();
    const order = s.orders.find((o) => o.number === no);
    // Card failures keep the hold so the buyer can retry until it expires.
    if (order && order.status === 'pending_payment' && order.expiresAt && new Date(order.expiresAt) < new Date()) release(s, order);
  },

  async releaseExpired(now) {
    return sweepExpired(db(), now);
  },

  async findMemberByPhone(phone) {
    const m = db().members.find((x) => x.phone === phone);
    return m ? clone(m) : null;
  },

  async getMember(id) {
    const m = db().members.find((x) => x.id === id);
    return m ? clone(m) : null;
  },

  async updateMemberName(memberId: string, displayName: string) {
    const trimmed = displayName.trim();
    if (!trimmed) return { ok: false, message: '請填寫顯示名稱' };
    if (trimmed.length > 20) return { ok: false, message: '顯示名稱不可超過 20 字' };
    const m = db().members.find((x) => x.id === memberId);
    if (!m) return { ok: false, message: '找不到會員資料' };
    m.displayName = trimmed;
    return { ok: true };
  },

  async listMemberOrders(memberId) {
    const s = db();
    sweepExpired(s);
    return clone(s.orders.filter((o) => o.memberId === memberId));
  },

  async listPointEntries(memberId) {
    return clone(db().points.filter((p) => p.memberId === memberId));
  },

  async listNotifications(memberId) {
    return clone(db().notifications.filter((n) => n.memberId === memberId));
  },

  async markNotificationRead(memberId: string, notificationId: string) {
    const n = db().notifications.find((x) => x.id === notificationId && x.memberId === memberId);
    if (n && !n.readAt) n.readAt = new Date().toISOString();
  },

  async markAllNotificationsRead(memberId: string) {
    const now = new Date().toISOString();
    for (const n of db().notifications) {
      if (n.memberId === memberId && !n.readAt) n.readAt = now;
    }
  },

  async listMemberVouchers(memberId: string): Promise<Voucher[]> {
    const s = db();
    return s.vouchers
      .filter((v) => v.memberId === memberId)
      .map((v) => ({
        ...clone(v),
        locationName: s.locations.find((l) => l.id === v.locationId)?.name ?? null,
      }));
  },

  async listPickupQueue(locationId): Promise<PickupQueueItem[]> {
    const s = db();
    const today = new Date().toDateString();
    return s.orders
      .filter(
        (o) =>
          o.pickupLocationId === locationId &&
          o.channel !== 'store' &&
          (o.status === 'ready_for_pickup' || (o.status === 'picked_up' && o.pickedUpAt && new Date(o.pickedUpAt).toDateString() === today)),
      )
      .map((o) => ({ order: clone(o), customerName: s.members.find((m) => m.id === o.memberId)?.displayName ?? '訪客' }));
  },

  async listPendingTransfers(): Promise<AdminOrderRow[]> {
    const s = db();
    return [...s.orders]
      .filter((o) => o.status === 'pending_payment' && o.paymentMethod === 'bank_transfer')
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((o) => ({
        order: clone(o),
        customerName: s.members.find((m) => m.id === o.memberId)?.displayName || '會員',
      }));
  },

  async confirmBankTransfer(orderId: string, staffId: string, note?: string) {
    const s = db();
    const order = s.orders.find((o) => o.id === orderId);
    if (!order) return { ok: false, message: '找不到訂單' };
    if (order.paymentMethod !== 'bank_transfer') {
      return { ok: false, message: '此訂單非銀行轉帳付款，無法執行門市轉帳作業' };
    }

    if (
      order.transferConfirmedAt &&
      (['ready_for_pickup', 'paid', 'preparing', 'shipped', 'delivered', 'picked_up'] as OrderStatus[]).includes(order.status)
    ) {
      const existingVoucher = s.vouchers.find((v) => v.orderId === order.id && v.kind === 'pickup' && (v.status === 'active' || v.status === 'used'));
      return { ok: true, already: true, voucherCode: existingVoucher?.code };
    }

    if (order.status !== 'pending_payment') {
      return { ok: false, reason: 'NOT_PENDING', message: '訂單狀態無法確認入帳（可能已取消）' };
    }

    if (isTransferOverdue(order.expiresAt)) {
      return { ok: false, reason: 'OVERDUE', message: '已超過 24 小時付款期限，未決前不可直接視為已收款' };
    }

    order.transferConfirmedBy = staffId;
    order.transferConfirmedAt = new Date().toISOString();
    order.transferNote = note?.trim() || null;
    order.expiresAt = null;

    let voucherCode: string | undefined;
    if (order.fulfillment === 'pickup') {
      const token = uniquePickupToken(s);
      voucherCode = `PK-${token}`;
      order.status = 'ready_for_pickup';
      order.pickupToken = token;
      // Pickup orders keep stock_reservations intact; physical stock is deducted on pickup redemption!
      s.vouchers.unshift({
        id: randomUUID(),
        code: voucherCode,
        kind: 'pickup',
        status: 'active',
        memberId: order.memberId ?? '',
        orderId: order.id,
        locationId: order.pickupLocationId,
        slotLabel: order.pickupSlotLabel ?? '門市營業時間內',
        title: `自取取貨憑證・${order.number}`,
        rules: '請於有效期限內至指定門市出示本憑證 QR，由門市人員完成 −18°C 溫控與批號核銷後領取。',
        validUntil: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        issuedAt: new Date().toISOString(),
        usedAt: null,
        usedBy: null,
        boundLotNo: null,
        temperatureChecked: false,
        failureReason: null,
      });
      if (order.memberId) {
        addPoints(s, order.memberId, pointsEarnedFor(order.total), `訂單 ${order.number} 累點`, order.id);
        s.notifications.unshift({
          id: randomUUID(),
          memberId: order.memberId,
          kind: 'voucher_issued',
          orderId: order.id,
          message: '轉帳已確認，取貨憑證已發放至我的票夾',
          linkPath: '/account/wallet',
          createdAt: new Date().toISOString(),
          readAt: null,
        });
      }
    } else {
      consumeOrderReservations(s, order.id);
      order.status = 'paid';
      if (order.memberId) {
        addPoints(s, order.memberId, pointsEarnedFor(order.total), `訂單 ${order.number} 累點`, order.id);
        s.notifications.unshift({
          id: randomUUID(),
          memberId: order.memberId,
          kind: 'order_paid',
          orderId: order.id,
          message: '轉帳已確認，訂單準備出貨中',
          linkPath: `/account/orders/${order.id}`,
          createdAt: new Date().toISOString(),
          readAt: null,
        });
      }
    }

    return { ok: true, already: false, voucherCode };
  },

  async staffCancelTransferOrder(orderId: string, _staffId: string, note?: string) {
    const s = db();
    const order = s.orders.find((o) => o.id === orderId);
    if (!order) return { ok: false, message: '找不到訂單' };
    if (order.paymentMethod !== 'bank_transfer') {
      return { ok: false, message: '此訂單非銀行轉帳付款，無法執行門市轉帳作業' };
    }
    if (order.status === 'cancelled') return { ok: true, already: true };
    if (order.status !== 'pending_payment') {
      return { ok: false, message: '訂單已確認入帳或非待付款狀態，無法取消' };
    }

    s.reservations = s.reservations.filter((r) => r.orderId !== order.id);
    releaseSlotForOrder(s, order);
    if (order.memberId && order.pointsUsed > 0) {
      addPoints(s, order.memberId, order.pointsUsed, `訂單 ${order.number} 門市取消，退回折抵點數`, order.id);
    }
    order.status = 'cancelled';
    order.expiresAt = null;
    order.transferNote = note?.trim() || '門市確認取消';
    if (order.memberId) {
      s.notifications.unshift({
        id: randomUUID(),
        memberId: order.memberId,
        kind: 'order_cancelled',
        orderId: order.id,
        message: '轉帳訂單已由門市取消，保留庫存已釋放',
        linkPath: `/account/orders/${order.id}`,
        createdAt: new Date().toISOString(),
        readAt: null,
      });
    }
    return { ok: true, already: false };
  },

  async reissueOrderVoucher(orderId: string) {
    const s = db();
    const order = s.orders.find((o) => o.id === orderId);
    if (!order || order.fulfillment !== 'pickup' || order.status !== 'ready_for_pickup') {
      return { ok: false, message: '此訂單目前不可補發取貨憑證' };
    }
    const existing = s.vouchers.find((v) => v.orderId === order.id && v.kind === 'pickup' && v.status === 'active');
    if (existing) return { ok: true, already: true, voucherCode: existing.code };

    for (const v of s.vouchers) {
      if (v.orderId === order.id && v.kind === 'pickup' && v.status === 'issue_failed') {
        v.status = 'void';
      }
    }
    const token = uniquePickupToken(s);
    const code = `PK-${token}`;
    order.pickupToken = token;
    s.vouchers.unshift({
      id: randomUUID(),
      code,
      kind: 'pickup',
      status: 'active',
      memberId: order.memberId ?? '',
      orderId: order.id,
      locationId: order.pickupLocationId,
      slotLabel: order.pickupSlotLabel ?? '門市營業時間內',
      title: `自取取貨憑證・${order.number}`,
      rules: '請於有效期限內至指定門市出示本憑證 QR，由門市人員完成 −18°C 溫控與批號核銷後領取。',
      validUntil: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      issuedAt: new Date().toISOString(),
      usedAt: null,
      usedBy: null,
      boundLotNo: null,
      temperatureChecked: false,
      failureReason: null,
    });
    return { ok: true, already: false, voucherCode: code };
  },

  async lookupPickup(token, locationId): Promise<RedeemResult> {
    return resolvePickupTarget(db(), token, locationId).result;
  },

  async redeemPickup(token, locationId, staffId, opts): Promise<RedeemResult> {
    const s = db();
    const resolved = resolvePickupTarget(s, token, locationId);
    if (!resolved.order) return resolved.result;
    const order = resolved.order;
    const voucher = resolved.voucher;
    const lotTrimmed = opts?.lotNo?.trim() || null;

    if (order.paymentMethod === 'bank_transfer' || lotTrimmed) {
      if (!opts?.tempOk) {
        return { status: 'invalid_temp', order: clone(order), message: '請先確認 −18°C 溫控檢核通過再完成核銷' };
      }
      const today = todayTaipeiDate();
      const orderProductIds = new Set(order.items.map((i) => i.productId));
      const validLot =
        lotTrimmed !== null &&
        s.lots.some(
          (l) =>
            l.locationId === locationId &&
            l.lotNo === lotTrimmed &&
            l.expiresOn >= today &&
            l.qty > 0 &&
            orderProductIds.has(l.productId),
        );
      if (!validLot) {
        return { status: 'invalid_lot', order: clone(order), message: '請選擇或輸入有效的門市未過期生產批號' };
      }
    }

    if (s.reservations.some((r) => r.orderId === order.id)) {
      consumeOrderReservations(s, order.id);
    }

    const now = new Date().toISOString();
    order.status = 'picked_up';
    order.pickedUpAt = now;
    order.temperatureChecked = Boolean(opts?.tempOk);
    order.boundLotNo = lotTrimmed;
    if (voucher) {
      voucher.status = 'used';
      voucher.usedAt = now;
      voucher.usedBy = staffId;
      voucher.temperatureChecked = Boolean(opts?.tempOk);
      voucher.boundLotNo = lotTrimmed;
    }
    return { status: 'ok', order: clone(order), voucher: voucher ? clone(voucher) : null };
  },

  async lookupPosMember(phone: string) {
    const trimmed = phone.trim();
    if (!trimmed) return null;
    const m = db().members.find((x) => x.phone === trimmed);
    return m ? { displayName: m.displayName, points: m.points } : null;
  },

  async posSale(lines: CartLine[], locationId, memberPhone, _staffId, usePoints = false): Promise<PosSaleResult> {
    const s = db();
    const wanted = normalizeLines(lines);
    if (wanted.length === 0) return { ok: false, message: '請先選擇商品' };
    const cleanPhone = memberPhone?.trim() || null;
    const member = cleanPhone ? (s.members.find((m) => m.phone === cleanPhone) ?? null) : null;
    if (cleanPhone && !member) return { ok: false, message: '查無此會員手機，可不填直接結帳' };
    const priced: { product: Product; qty: number }[] = [];
    for (const l of wanted) {
      const product = s.products.find((p) => p.slug === l.slug && p.isActive);
      if (!product) return { ok: false, message: '商品不存在' };
      const remaining = availableAt(s, product.id, locationId);
      if (remaining < l.qty) return { ok: false, message: `${product.name}門市庫存不足，目前剩 ${remaining} 份` };
      priced.push({ product, qty: l.qty });
    }
    const quote = computeQuote({
      lines: priced.map((p) => ({ unitPrice: p.product.price, qty: p.qty })),
      fulfillment: 'pickup',
      eventDiscount: 0,
      pointsBalance: member?.points ?? 0,
      usePoints: Boolean(usePoints && member),
    });
    for (const { product, qty } of priced) {
      for (const allocation of allocateStock(s, product.id, locationId, qty)) {
        allocation.lot.qty -= allocation.qty;
      }
    }
    const now = new Date().toISOString();
    const order: Order = {
      id: randomUUID(),
      number: nextOrderNumber(s, 'S'),
      memberId: member?.id ?? null,
      channel: 'store',
      eventId: null,
      fulfillment: 'pickup',
      status: 'picked_up',
      paymentMethod: null,
      subtotal: quote.subtotal,
      shippingFee: 0,
      discount: 0,
      pointsUsed: quote.pointsUsed,
      total: quote.total,
      pickupLocationId: locationId,
      pickupToken: null,
      pickedUpAt: now,
      shippingAddress: null,
      createdAt: now,
      expiresAt: null,
      items: priced.map(({ product, qty }) => ({ productId: product.id, name: product.name, qty, unitPrice: product.price })),
    };
    s.orders.unshift(order);
    if (member) {
      if (quote.pointsUsed > 0) addPoints(s, member.id, -quote.pointsUsed, `門市消費 ${order.number} 折抵`, order.id);
      addPoints(s, member.id, pointsEarnedFor(quote.total), `門市消費 ${order.number} 累點`, order.id);
    }
    return { ok: true, order: clone(order), member: member ? clone(s.members.find((m) => m.id === member.id)!) : null };
  },

  async listLocations() {
    return clone(db().locations);
  },

  async listPickupSlots(locationId: string) {
    return clone(
      db()
        .pickupSlots.filter((sl) => sl.locationId === locationId)
        .sort((a, b) => a.slotDate.localeCompare(b.slotDate) || a.id.localeCompare(b.id)),
    );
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

  async getLotTrace(lotNo: string): Promise<LotTrace | null> {
    const s = db();
    const norm = lotNo.trim().toUpperCase();
    if (!norm) return null;
    const lot = s.lots
      .filter((l) => l.lotNo.toUpperCase() === norm)
      .sort((a, b) => b.expiresOn.localeCompare(a.expiresOn) || a.id.localeCompare(b.id))[0];
    if (!lot) return null;
    const p = s.products.find((x) => x.id === lot.productId);
    if (!p) return null;
    const today = todayTaipeiDate();
    return {
      lotNo: lot.lotNo,
      origin: lot.origin?.trim() || '台灣在地嚴選',
      supplier: lot.supplier?.trim() || '喜宴好味中央廚房嚴選供應鏈',
      inspectedOn: lot.inspectedOn ?? null,
      expiresOn: lot.expiresOn,
      isExpired: lot.expiresOn < today,
      product: {
        slug: p.slug,
        name: p.name,
        category: p.category,
        servings: p.servings,
        netWeightG: p.netWeightG,
        storage: p.storage,
        shelfLifeDays: p.shelfLifeDays,
        ingredients: [...p.ingredients],
        allergens: [...p.allergens],
        heating: [...p.heating],
      },
    };
  },

  async getLatestLotNoForProduct(productId: string): Promise<string | null> {
    const today = todayTaipeiDate();
    const lot = db()
      .lots.filter((l) => l.productId === productId && l.expiresOn >= today && l.qty > 0)
      .sort((a, b) => b.expiresOn.localeCompare(a.expiresOn) || a.id.localeCompare(b.id))[0];
    return lot?.lotNo ?? null;
  },

  async createLot(input: CreateLotInput, actorId: string) {
    const s = db();
    const lotNo = input.lotNo.trim();
    if (!s.products.some((p) => p.id === input.productId)) return { ok: false, message: '找不到指定的商品' };
    if (!s.locations.some((l) => l.id === input.locationId)) return { ok: false, message: '找不到指定的庫存據點' };
    if (!lotNo) return { ok: false, message: '請填寫批號' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.expiresOn)) return { ok: false, message: '請選擇有效期限' };
    if (!Number.isInteger(input.qty) || input.qty <= 0) return { ok: false, message: '進貨數量必須大於 0' };
    if (s.lots.some((l) => l.productId === input.productId && l.locationId === input.locationId && l.lotNo === lotNo)) {
      return { ok: false, message: '此商品在該據點已有相同批號' };
    }
    const lot: InventoryLot = {
      id: randomUUID(),
      productId: input.productId,
      locationId: input.locationId,
      lotNo,
      expiresOn: input.expiresOn,
      qty: input.qty,
      origin: input.origin?.trim() || '',
      supplier: input.supplier?.trim() || '',
      inspectedOn: input.inspectedOn ?? todayTaipeiDate(),
    };
    s.lots.push(lot);
    const actor = s.members.find((m) => m.id === actorId)?.displayName ?? '管理者';
    s.adjustments.unshift({
      id: randomUUID(),
      lotId: lot.id,
      delta: input.qty,
      reason: '新批次入庫',
      actor,
      createdAt: new Date().toISOString(),
    });
    return { ok: true, lot: clone(lot) };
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

  async createProduct(input: CreateProductInput) {
    const s = db();
    const slug = input.slug.trim().toLowerCase();
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
      return { ok: false, message: '商品代碼僅限小寫英文、數字與連字號' };
    }
    if (s.products.some((p) => p.slug === slug)) {
      return { ok: false, message: '這個商品代碼已被使用，請換一個' };
    }
    const product: Product = {
      id: randomUUID(),
      slug,
      name: input.name,
      category: input.category,
      description: input.description,
      price: input.price,
      servings: input.servings,
      netWeightG: input.netWeightG,
      ingredients: [...input.ingredients],
      allergens: [...input.allergens],
      storage: input.storage,
      shelfLifeDays: input.shelfLifeDays,
      heating: [...input.heating],
      tone: input.tone ?? '#8E3B2A',
      imageUrl: input.imageUrl ?? null,
      status: isLabelComplete(input) ? 'ready' : 'draft',
      isActive: false,
    };
    s.products.push(product);
    return { ok: true, product: clone(product) };
  },

  async updateProduct(slug, u: LabelUpdate) {
    const s = db();
    const p = s.products.find((x) => x.slug === slug);
    if (!p) throw new Error('Product not found');
    const { imageUrl, ...rest } = u;
    Object.assign(p, rest);
    if (imageUrl !== undefined) p.imageUrl = imageUrl;
    p.status = isLabelComplete(p) ? 'ready' : 'draft';
    if (p.status === 'draft' || p.price <= 0) p.isActive = false;
    return clone(p);
  },

  async setProductActive(slug, active) {
    const s = db();
    const p = s.products.find((x) => x.slug === slug);
    if (!p) return { ok: false, message: '找不到商品' };
    if (active) {
      const today = todayTaipeiDate();
      const sellableStock = s.lots
        .filter((l) => l.productId === p.id && l.expiresOn >= today && l.qty > 0)
        .reduce((sum, l) => sum + l.qty, 0);
      const readiness = evaluatePublishReadiness(p, sellableStock);
      if (!readiness.canPublish) {
        return { ok: false, message: readiness.reasons.join('；') };
      }
    }
    p.isActive = active;
    return { ok: true };
  },

  async listAllOrders(opts?: { limit?: number }): Promise<AdminOrderRow[]> {
    const s = db();
    sweepExpired(s);
    const limit = opts?.limit ?? 100;
    return [...s.orders]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit)
      .map((o) => ({ order: clone(o), customerName: s.members.find((m) => m.id === o.memberId)?.displayName ?? '現場顧客' }));
  },

  async listProductReviews(productId: string): Promise<ProductReview[]> {
    return db()
      .reviews.filter((r) => r.productId === productId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  },

  async listReviewSummaries(): Promise<Record<string, ReviewSummary>> {
    const grouped = new Map<string, { sum: number; count: number }>();
    for (const r of db().reviews) {
      const curr = grouped.get(r.productId) ?? { sum: 0, count: 0 };
      curr.sum += r.rating;
      curr.count += 1;
      grouped.set(r.productId, curr);
    }
    const result: Record<string, ReviewSummary> = {};
    for (const [productId, { sum, count }] of grouped) {
      result[productId] = { productId, count, averageRating: Math.round((sum / count) * 10) / 10 };
    }
    return result;
  },

  async listOrderReviews(orderId: string): Promise<ProductReview[]> {
    return db()
      .reviews.filter((r) => r.orderId === orderId)
      .map(clone);
  },

  async submitReview({ orderId, productId, memberId, rating, comment }) {
    const s = db();
    const order = s.orders.find((o) => o.id === orderId);
    if (!order || order.memberId !== memberId) {
      return { ok: false, message: '無權限評價此訂單' };
    }
    if (!isReviewableStatus(order.status)) {
      return { ok: false, message: '僅限已付款的有效訂單可以留下評價' };
    }
    if (!order.items.some((i) => i.productId === productId)) {
      return { ok: false, message: '這筆訂單未包含此商品' };
    }
    const trimmed = comment.trim();
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return { ok: false, message: '評分需為 1 到 5 顆星' };
    }
    if (trimmed.length < 2 || trimmed.length > 300) {
      return { ok: false, message: '評價內容請輸入 2 至 300 字' };
    }

    const member = s.members.find((m) => m.id === memberId);
    const authorName = maskAuthorName(member?.displayName ?? '');
    const eventCoupleName = order.eventId ? (s.events.find((e) => e.id === order.eventId)?.coupleName ?? null) : null;
    const now = new Date().toISOString();

    const existing = s.reviews.find((r) => r.orderId === orderId && r.productId === productId);
    if (existing) {
      existing.rating = rating;
      existing.comment = trimmed;
      existing.authorName = authorName;
      existing.updatedAt = now;
      return { ok: true, review: clone(existing) };
    }

    const review: ProductReview = {
      id: randomUUID(),
      productId,
      orderId,
      memberId,
      authorName,
      rating,
      comment: trimmed,
      eventCoupleName,
      createdAt: now,
      updatedAt: now,
    };
    s.reviews.unshift(review);
    return { ok: true, review: clone(review) };
  },

  async getAdminOrder(orderId: string): Promise<AdminOrderRow | null> {
    const s = db();
    sweepExpired(s);
    const o = s.orders.find((x) => x.id === orderId);
    if (!o) return null;
    return { order: clone(o), customerName: s.members.find((m) => m.id === o.memberId)?.displayName ?? '現場顧客' };
  },

  async advanceOrder(orderId, to: OrderStatus) {
    const o = db().orders.find((x) => x.id === orderId);
    if (!o) return { ok: false, message: '找不到訂單' };
    if (NEXT_STATUS[o.status] !== to) return { ok: false, message: '這個狀態不能直接改成目標狀態' };
    o.status = to;
    return { ok: true };
  },

  async cancelOrder(orderId: string, actorId: string, isAdmin: boolean) {
    const s = db();
    sweepExpired(s);
    const o = s.orders.find((x) => x.id === orderId);
    if (!o) return { ok: false, message: '找不到訂單' };
    if (!isAdmin && o.memberId !== actorId) return { ok: false, message: '無權限取消此訂單' };
    if (o.status !== 'pending_payment') return { ok: false, message: '只有待付款訂單才能取消' };
    s.reservations = s.reservations.filter((r) => r.orderId !== o.id);
    releaseSlotForOrder(s, o);
    if (o.memberId && o.pointsUsed > 0) {
      addPoints(s, o.memberId, o.pointsUsed, `訂單 ${o.number} 取消，退回折抵點數`, o.id);
    }
    o.status = 'cancelled';
    o.expiresAt = null;
    return { ok: true };
  },

  async refundOrder(orderId: string, actorId: string) {
    const s = db();
    const o = s.orders.find((x) => x.id === orderId);
    if (!o) return { ok: false, message: '找不到訂單' };
    const preHandoff: OrderStatus[] = ['paid', 'preparing', 'ready_for_pickup'];
    const postHandoff: OrderStatus[] = ['shipped', 'delivered', 'picked_up'];
    if (!preHandoff.includes(o.status) && !postHandoff.includes(o.status)) {
      return { ok: false, message: '目前訂單狀態無法退款' };
    }

    let restocked = false;
    if (preHandoff.includes(o.status)) {
      releaseSlotForOrder(s, o);
      if (s.reservations.some((r) => r.orderId === o.id)) {
        s.reservations = s.reservations.filter((r) => r.orderId !== o.id);
        restocked = true;
      } else {
        const targetLocation = o.fulfillment === 'pickup' ? (o.pickupLocationId ?? resolveFulfillmentLocationId('pickup', s.locations)) : resolveFulfillmentLocationId('delivery', s.locations);
        const actor = s.members.find((m) => m.id === actorId)?.displayName ?? '管理者';
        for (const item of [...o.items].sort((a, b) => a.productId.localeCompare(b.productId))) {
          const lot = sellableLotsAt(s, item.productId, targetLocation).sort((a, b) => a.expiresOn.localeCompare(b.expiresOn) || a.id.localeCompare(b.id))[0];
          if (lot) {
            lot.qty += item.qty;
            s.adjustments.unshift({
              id: randomUUID(),
              lotId: lot.id,
              delta: item.qty,
              reason: `訂單 ${o.number} 退款回補`,
              actor,
              createdAt: new Date().toISOString(),
            });
            restocked = true;
          }
        }
      }
    }

    for (const v of s.vouchers) {
      if (v.orderId === o.id && v.status === 'active') {
        v.status = 'void';
      }
    }

    if (o.memberId) {
      if (o.pointsUsed > 0) {
        addPoints(s, o.memberId, o.pointsUsed, `訂單 ${o.number} 退款，退回折抵點數`, o.id);
      }
      const earned = pointsEarnedFor(o.total);
      if (earned > 0) {
        const member = s.members.find((m) => m.id === o.memberId);
        const clawback = Math.min(member?.points ?? 0, earned);
        if (clawback > 0) {
          addPoints(s, o.memberId, -clawback, `訂單 ${o.number} 退款，收回累點`, o.id);
        }
      }
    }

    o.status = 'refunded';
    o.expiresAt = null;
    return { ok: true, restocked };
  },

  async listEventStats(): Promise<EventStats[]> {
    const s = db();
    return s.events
      .map((event) => {
        const orders = s.orders.filter(
          (o) => o.eventId === event.id && o.status !== 'pending_payment' && o.status !== 'cancelled' && o.status !== 'refunded',
        );
        return { event: clone(event), orders: orders.length, revenue: orders.reduce((sum, o) => sum + o.total, 0) };
      })
      .sort((a, b) => b.event.eventDate.localeCompare(a.event.eventDate));
  },

  async createEvent(input) {
    const s = db();
    const base = input.id ?? `ev-${input.eventDate.replace(/-/g, '')}`;
    let id = base;
    for (let i = 2; s.events.some((e) => e.id === id); i++) id = `${base}-${i}`;
    const event: BanquetEvent = { ...input, id };
    s.events.unshift(event);
    return clone(event);
  },
};
