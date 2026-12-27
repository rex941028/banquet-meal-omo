import 'server-only';
import { randomInt, randomUUID } from 'node:crypto';
import type {
  AuditAction,
  AuditEntry,
  StaffMember,
  ChatTurn,
  Coupon,
  Promotion,
  PreorderCampaign,
  InventoryLot,
  Location,
  Member,
  Notification,
  MemberCoupon,
  GiftBox,
  GiftRequest,
  TraceRecord,
  NotificationDelivery,
  Order,
  PickupSlot,
  PointEntry,
  PointKind,
  Product,
  ProductWithStock,
  Refund,
  ReturnRecord,
  StockAdjustment,
  ProductReview,
  LotRecall,
  TierChange,
  RecallOrderRow,
  RedemptionTicket,
} from '@/types/domain';
import type {
  CancelOrderResult,
  CommitResult,
  CreateOrderInput,
  CreateOrderResult,
  MarkRefundResult,
  PaymentConfirmation,
  PickupDeadlineRun,
  RedeemResult,
  RegisterReturnResult,
  RescheduleResult,
  IssueCouponResult,
  ClaimedDelivery,
  GiftRequestResult,
  SaveTraceResult,
  TraceDocument,
  RetryDeliveryResult,
  ReturnableOrder,
  SubmitReviewResult,
  TicketLookup,
  IssueTicketResult,
} from '@/types/contracts';
import { computeQuote, PAYMENT_HOLD_MINUTES } from '@/lib/orders/pricing';
import { isLabelComplete } from '@/lib/products/label';
import { isOverdue, pickupDueFrom, reminderDue } from '@/lib/orders/pickup-deadline';
import { dispositionAllowed, returnPointShare } from '@/lib/returns/rules';
import { consumeFifo, creditExpiry, creditsToRemind, dueCredits, refundExpiry, type OpenCredit } from '@/lib/points/rules';
import { checkInvoice } from '@/lib/orders/invoice';
import { checkTraceDocument, normalizeLot, taipeiToday, type TraceDocType } from '@/lib/trace/rules';
import { bestPromotion, type PromoLine } from '@/lib/promotions/rules';
import { addonSplit, bundleAvailable, mergeAddonLines } from '@/lib/bundles/rules';
import { campaignState, earlyPriceError, holdsStock, preorderPrice, remaining as preorderLeft, validPickupDate } from '@/lib/preorders/rules';
import { DEFAULT_SAFETY_STOCK, daysUntil, lotExpired, lotLevel, stockLevel, type StockAlert } from '@/lib/inventory/alerts';
import { afterFailure, CLAIM_LEASE_MIN, NOT_LINKED } from '@/lib/notifications/delivery';
import { SLOT_CAPACITY, slotBookable, slotDayEnd, slotTimes } from '@/lib/orders/pickup-slots';
import { moneyShare, refundableWhenOverdue, refundDueAt } from '@/lib/refunds/rules';
import { DEMO_MEMBERS, SEED_GIFT_SETTINGS, SEED_LOCATIONS, SEED_PRODUCTS, SEED_ADDONS, SEED_BUNDLES, seedCoupons, seedLots, seedPreorders, seedPromotions, seedTickets } from './seed';
import { checkGiftContact, checkGiftDate, checkGiftQty, giftOrderable, taipeiDate } from '@/lib/gifts/rules';
import { couponBlock, couponCodeTaken, couponDiscount, couponTermsDiffer, eligibleAmount, COUPON_BLOCK_LABEL } from '@/lib/coupons/rules';
import { resolveStoreLocationId } from '@/lib/locations/resolve';
import { normalizeTicketCode, ticketState } from '@/lib/wallet/wallet';
import { authorLabel, canReview, checkReviewInput, HIDE_REASON_MAX_LENGTH, REPLY_MAX_LENGTH, REVIEW_ERROR } from '@/lib/reviews/rules';
import { maskPhone } from '@/lib/utils';
import { needsSecondReview } from '@/lib/audit/rules';
import { otherActiveAdmins, STAFF_ERRORS } from '@/lib/staff/rules';
import { normalizeTwPhone } from '@/lib/utils';
import { makeReferralCode, normalizeReferralCode, REFERRAL_ERRORS, REFERRAL_POINTS } from '@/lib/members/referral';
import { BIRTHDAY_CHANGES_ALLOWED, BIRTHDAY_GIFT_POINTS, taipeiYearMonth, validBirthday } from '@/lib/members/birthday';
import { multiplierText, nextTier, tierFor, tierPointsFor, tierRule, tierSpend, type MemberTier } from '@/lib/members/tiers';
import type { AdminOrderRow, LabelUpdate, PickupQueueItem, Repo, StockAlertLogEntry } from './repo';
import type { AnalyticsSource, TableStat } from '@/types/analytics';
import { demoHistory } from '@/lib/analytics/demo-history';
import { demoChatHistory } from './demo-chat';
import { STATUS_TABLES } from '@/lib/analytics/tables';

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

/** Disposal / food-safety pool (stock_disposals). */
interface Disposal {
  source: 'return' | 'overdue';
  orderId: string;
  returnId: string | null;
  productId: string;
  lotId: string | null;
  qty: number;
  reason: string;
  actorId: string | null;
  createdAt: string;
}

/** notification_deliveries row. */
type DeliveryRow = Pick<NotificationDelivery, 'id' | 'notificationId' | 'status' | 'attempts' | 'lastError' | 'nextAttemptAt' | 'sentAt' | 'createdAt'>;

/** member_coupons row. */
type CouponRow = Omit<MemberCoupon, 'coupon'> & { couponId: string };

interface Store {
  allocations: Allocation[];
  refunds: Refund[];
  returns: (ReturnRecord & { requestKey: string; handledById: string })[];
  disposals: Disposal[];
  products: Product[];
  locations: Location[];
  lots: InventoryLot[];
  reservations: Reservation[];
  members: Member[];
  orders: Order[];
  /** orders.request_key: the checkout each order came from (31.2 AC-3). */
  orderRequests: { memberId: string; requestKey: string; orderId: string }[];
  points: PointEntry[];
  notifications: Notification[];
  adjustments: StockAdjustment[];
  payments: Set<string>;
  orderSeq: number;
  chatTurns: ChatTurn[];
  slots: PickupSlot[];
  coupons: Coupon[];
  memberCoupons: CouponRow[];
  promotions: Promotion[];
  preorders: (Omit<PreorderCampaign, 'items'> & { items: { productId: string; earlyPrice: number | null; quota: number; sold: number }[] })[];
  bundles: { bundleId: string; productId: string; qty: number }[];
  addons: { productId: string; addonPrice: number; maxQty: number; isActive: boolean }[];
  deliveries: DeliveryRow[];
  safetyStock: Map<string, number>;
  alertLog: (StockAlertLogEntry & { key: string })[];
  giftSettings: { productId: string; minOrderQty: number; leadDays: number }[];
  giftRequests: (GiftRequest & { requestKey: string; productId: string; memberId: string | null })[];
  reviews: Omit<ProductReview, 'productSlug' | 'productName'>[];
  favorites: { memberId: string; productId: string; createdAt: string }[];
  restockRequests: { memberId: string; productId: string; createdAt: string }[];
  recalls: (LotRecall & { key: string; recalledBy: string })[];
  memberTiers: Record<string, { tier: MemberTier; spend: number }>;
  tierChanges: (TierChange & { memberId: string })[];
  birthdays: Record<string, { month: number; day: number; changesUsed: number }>;
  birthdayGifts: { memberId: string; year: number; createdAt: string }[];
  referralCodes: Record<string, string>;
  auditLog: AuditRecord[];
  inboxReads: Record<string, string[]>;
  referrals: { refereeId: string; referrerId: string; status: 'pending' | 'rewarded' | 'void'; orderId: string | null; createdAt: string }[];
  tickets: (RedemptionTicket & { usedBy: string | null })[];
  traces: (Omit<TraceRecord, 'productSlug' | 'productName'> & { document: { name: string; type: string; bytes: Uint8Array } })[];
}

function createStore(): Store {
  return {
    allocations: [],
    refunds: [],
    returns: [],
    disposals: [],
    products: structuredClone(SEED_PRODUCTS),
    locations: structuredClone(SEED_LOCATIONS),
    lots: seedLots(),
    reservations: [],
    members: structuredClone(DEMO_MEMBERS),
    orders: [],
    orderRequests: [],
    points: [seedCredit(DEMO_MEMBERS[0]!.id, 120, new Date(Date.now() - 1000 * 60 * 60 * 24 * 40))],
    notifications: [],
    adjustments: [],
    payments: new Set(),
    orderSeq: 0,
    chatTurns: demoChatHistory(),
    slots: [],
    deliveries: [],
    safetyStock: new Map(),
    alertLog: [],
    giftSettings: SEED_GIFT_SETTINGS.flatMap((g) => {
      const p = SEED_PRODUCTS.find((x) => x.slug === g.slug);
      return p ? [{ productId: p.id, minOrderQty: g.minOrderQty, leadDays: g.leadDays }] : [];
    }),
    giftRequests: [],
    traces: [],
    reviews: [],
    favorites: [],
    restockRequests: [],
    recalls: [],
    memberTiers: {},
    tierChanges: [],
    birthdays: {},
    birthdayGifts: [],
    referralCodes: {},
    auditLog: [],
    inboxReads: {},
    referrals: [],
    tickets: seedTickets().map((t) => ({ ...t, usedBy: null })),
    coupons: seedCoupons(),
    preorders: seedPreorders().map((c) => ({
      ...c,
      items: c.items.map((i) => ({ productId: SEED_PRODUCTS.find((p) => p.slug === i.slug)!.id, earlyPrice: i.earlyPrice, quota: i.quota, sold: 0 })),
    })),
    bundles: SEED_BUNDLES.flatMap((b) =>
      b.items.map((i) => ({ bundleId: b.id, productId: SEED_PRODUCTS.find((p) => p.slug === i.slug)!.id, qty: i.qty })),
    ),
    addons: SEED_ADDONS.map((a) => ({ productId: SEED_PRODUCTS.find((p) => p.slug === a.slug)!.id, addonPrice: a.addonPrice, maxQty: a.maxQty, isActive: true })),
    promotions: seedPromotions().map(({ giftSlug, ...p }) => {
      const gift = giftSlug ? SEED_PRODUCTS.find((x) => x.slug === giftSlug) : undefined;
      return { ...p, giftProductId: gift?.id ?? null, giftName: gift?.name ?? null };
    }),
    memberCoupons: seedCoupons().map((c) => ({
      id: randomUUID(),
      memberId: DEMO_MEMBERS[0]!.id,
      couponId: c.id,
      status: 'available' as const,
      orderId: null,
      grantedAt: new Date().toISOString(),
      usedAt: null,
    })),
  };
}

/** A ticket as members and staff see it (without who redeemed it). */
function publicTicket(t: RedemptionTicket & { usedBy: string | null }): RedemptionTicket {
  const copy: Partial<typeof t> = structuredClone(t);
  delete copy.usedBy;
  return copy as RedemptionTicket;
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

/** Mirrors ensure_pickup_slots: keep 14 days of slots at every store. */
function ensureSlots(s: Store, now: Date): number {
  let added = 0;
  for (const loc of s.locations.filter((l) => l.type === 'store')) {
    for (const t of slotTimes(now)) {
      if (s.slots.some((x) => x.locationId === loc.id && x.startsAt === t.startsAt)) continue;
      s.slots.push({ id: randomUUID(), locationId: loc.id, ...t, capacity: SLOT_CAPACITY, booked: 0 });
      added += 1;
    }
  }
  s.slots.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  return added;
}

/** Mirrors _release_slot: give the place back. */
function releaseSlot(s: Store, order: Order): void {
  const slot = order.pickupSlot && s.slots.find((x) => x.id === order.pickupSlot!.id);
  if (slot && slot.booked > 0) slot.booked -= 1;
}

const slotRef = (slot: PickupSlot) => ({ id: slot.id, startsAt: slot.startsAt, endsAt: slot.endsAt });

/** Insert a notification; mirrors the _queue_notification_delivery trigger. */
const recallKey = (lotNo: string) => lotNo.trim().toUpperCase();

/** US-13.2: picked-up (or later returned) orders that took units of these lots. Mirrors _recall_orders. */
function recallOrders(s: Store, lotIds: string[]): RecallOrderRow[] {
  return s.allocations
    .filter((a) => lotIds.includes(a.lotId))
    .flatMap((a) => {
      const o = s.orders.find((x) => x.id === a.orderId);
      if (!o || (o.status !== 'picked_up' && o.status !== 'returned')) return [];
      const m = s.members.find((x) => x.id === o.memberId);
      return [{ orderId: o.id, orderNumber: o.number, memberName: m?.displayName || '會員', maskedPhone: maskPhone(m?.phone ?? ''), productName: s.products.find((p) => p.id === a.productId)?.name ?? '', qty: a.qty }];
    })
    .sort((a, b) => a.orderNumber.localeCompare(b.orderNumber));
}

function publicRecall(r: Store['recalls'][number]): LotRecall {
  return clone({
    id: r.id,
    lotNo: r.lotNo,
    productName: r.productName,
    reason: r.reason,
    recalledByName: r.recalledByName,
    ordersCount: r.ordersCount,
    membersNotified: r.membersNotified,
    reservationsMoved: r.reservationsMoved,
    ordersShort: r.ordersShort,
    createdAt: r.createdAt,
  });
}

/**
 * US-12.3 (#85): one back_in_stock notice per request whose product can be bought
 * at the pickup store again; the request is cleared so it is never sent twice.
 * Mirrors notify_restocked in supabase/migrations/20261219230000_restock_notices.sql.
 */
function notifyRestocked(s: Store, now = new Date()): number {
  let sent = 0;
  for (const r of [...s.restockRequests]) {
    const p = s.products.find((x) => x.id === r.productId);
    if (!p || !p.isActive || withStock(s, p).available <= 0) continue;
    s.restockRequests = s.restockRequests.filter((x) => x !== r);
    notify(s, { id: randomUUID(), memberId: r.memberId, kind: 'back_in_stock', orderId: null, productSlug: p.slug, createdAt: now.toISOString() });
    sent += 1;
  }
  return sent;
}

function notify(s: Store, n: Notification): void {
  s.notifications.unshift(n);
  const lineUserId = s.members.find((m) => m.id === n.memberId)?.lineUserId ?? null;
  s.deliveries.unshift({
    id: randomUUID(),
    notificationId: n.id,
    status: lineUserId ? 'pending' : 'skipped',
    attempts: 0,
    lastError: lineUserId ? null : NOT_LINKED,
    nextAttemptAt: lineUserId ? n.createdAt : null,
    sentAt: null,
    createdAt: n.createdAt,
  });
}

function traceView(s: Store, t: Store['traces'][number]): TraceRecord {
  const { document: _document, ...rest } = t;
  void _document;
  const product = s.products.find((p) => p.id === t.productId);
  return clone({ ...rest, productSlug: product?.slug ?? '', productName: product?.name ?? '' });
}

function giftBox(s: Store, p: Product): GiftBox | null {
  const g = s.giftSettings.find((x) => x.productId === p.id);
  if (!g) return null;
  const supply = s.locations.reduce((sum, loc) => sum + availableAt(s, p.id, loc.id), 0);
  return { product: withStock(s, p), minOrderQty: g.minOrderQty, leadDays: g.leadDays, supply };
}

/** Mirrors _stock_alerts. */
function stockAlerts(s: Store, now: Date): StockAlert[] {
  const store = resolveStoreLocationId(s.locations);
  const out: StockAlert[] = [];
  for (const p of s.products.filter((x) => x.isActive && x.status === 'ready' && bundleParts(s, x.id).length === 0)) {
    const safety = s.safetyStock.get(p.id) ?? DEFAULT_SAFETY_STOCK;
    const available = lotsAt(s, p.id, store)
      .filter((l) => !lotExpired(l.expiresOn, now) && !l.recalledAt)
      .reduce((sum, l) => sum + Math.max(l.qty - reservedQty(s, l.id), 0), 0);
    const level = stockLevel(available, safety);
    if (level) {
      out.push({ kind: 'low_stock', level, productId: p.id, productName: p.name, lotId: null, lotNo: null, locationId: store, qty: available, safetyStock: safety, expiresOn: null, daysLeft: null });
    }
  }
  for (const l of s.lots.filter((x) => x.qty > 0)) {
    const days = daysUntil(l.expiresOn, now);
    const level = lotLevel(days);
    // A recalled lot is only listed for disposal, never as something to sell before it expires (US-13.2).
    if (!level || (l.recalledAt && level !== 'expired')) continue;
    const p = s.products.find((x) => x.id === l.productId);
    out.push({
      kind: level === 'expired' ? 'expired' : 'expiring',
      level,
      productId: l.productId,
      productName: p?.name ?? '',
      lotId: l.id,
      lotNo: l.lotNo,
      locationId: l.locationId,
      qty: l.qty,
      safetyStock: null,
      expiresOn: l.expiresOn,
      daysLeft: days,
    });
  }
  return out;
}

/** Mirrors the order_items inserts: bundles keep their components, add-ons merge into the product's line. */
function orderItems(s: Store, priced: { product: Product; qty: number }[], addons: { product: Product; qty: number; addonUnits: number }[]): Order['items'] {
  const items: Order['items'] = priced.map(({ product, qty }) => {
    const parts = bundleParts(s, product.id);
    const components = parts.length
      ? parts
          .map((b) => ({ name: s.products.find((x) => x.id === b.productId)!.name, qty: b.qty }))
          .sort((a, b) => a.name.localeCompare(b.name))
      : null;
    return { productId: product.id, name: product.name, qty, unitPrice: product.price, components, addonQty: 0 };
  });
  for (const a of addons) {
    const line = items.find((i) => i.productId === a.product.id);
    if (line) Object.assign(line, { qty: line.qty + a.qty, addonQty: a.addonUnits });
    else items.push({ productId: a.product.id, name: a.product.name, qty: a.qty, unitPrice: a.product.price, components: null, addonQty: a.addonUnits });
  }
  return items;
}

/** Mirrors _best_promotion with the gift stock left after everything the order takes (`need`). */
function promotionFor(s: Store, lines: PromoLine[], need: Map<string, number>, locationId: string, now: Date) {
  return bestPromotion(s.promotions, lines, now, {
    stock: (productId) => availableAt(s, productId, locationId) - (need.get(productId) ?? 0),
    price: (productId) => s.products.find((p) => p.id === productId)?.price ?? 0,
    name: (productId) => s.products.find((p) => p.id === productId)?.name ?? '',
  });
}

/** Mirrors _release_coupon: give back the coupon a cancelled order used. */
function releaseCoupon(s: Store, order: Order): void {
  for (const mc of s.memberCoupons) {
    if (mc.orderId === order.id && mc.status === 'used') Object.assign(mc, { status: 'available', orderId: null, usedAt: null });
  }
}

function withCoupon(s: Store, mc: CouponRow): MemberCoupon {
  const { couponId, ...rest } = mc;
  return clone({ ...rest, coupon: s.coupons.find((c) => c.id === couponId)! });
}

function reservedQty(s: Store, lotId: string): number {
  return s.reservations.filter((r) => r.lotId === lotId).reduce((sum, r) => sum + r.qty, 0);
}

function lotsAt(s: Store, productId: string, locationId: string): InventoryLot[] {
  return s.lots.filter((lot) => lot.productId === productId && lot.locationId === locationId);
}

function unreservedQty(s: Store, lot: InventoryLot): number {
  // Mirrors _inventory_lot_availability: expired (30.3 AC-2) and recalled (US-13.2) lots are not sellable.
  if (lotExpired(lot.expiresOn, new Date()) || lot.recalledAt) return 0;
  return lot.qty - reservedQty(s, lot.id);
}

/** US-12.1: the open campaign selling this product, for the menu badge. */
function preorderBadge(s: Store, productId: string): { preorder?: NonNullable<ProductWithStock['preorder']> } {
  const now = new Date();
  for (const c of s.preorders) {
    const item = c.items.find((i) => i.productId === productId);
    if (item && campaignState(c, now) === 'open') return { preorder: { campaignId: c.id, title: c.title, closesAt: c.closesAt, remaining: preorderLeft(item) } };
  }
  return {};
}

function toCampaign(s: Store, c: Store['preorders'][number]): PreorderCampaign {
  return clone({
    ...c,
    items: c.items.map((i) => {
      const p = s.products.find((x) => x.id === i.productId)!;
      return { productId: p.id, slug: p.slug, name: p.name, price: p.price, earlyPrice: i.earlyPrice, quota: i.quota, sold: i.sold };
    }),
  });
}

/** Mirrors _release_preorder_quota. */
function releasePreorder(s: Store, order: Order): void {
  if (!order.preorder) return;
  const c = s.preorders.find((x) => x.id === order.preorder!.campaignId);
  for (const i of order.items) {
    const item = c?.items.find((x) => x.productId === i.productId);
    if (item) item.sold = Math.max(item.sold - i.qty, 0);
  }
}

function bundleParts(s: Store, productId: string) {
  return s.bundles.filter((b) => b.bundleId === productId);
}

/** What the store's lots hold for new reservations, before what preorders are about to collect. */
function onHand(s: Store, productId: string, locationId: string): number {
  return lotsAt(s, productId, locationId).reduce((sum, lot) => sum + unreservedQty(s, lot), 0);
}

/** Mirrors _preorder_units: what an order takes from the store, per product; a set counts as its dishes. */
function preorderUnits(s: Store, order: Order): Map<string, number> {
  const units = new Map<string, number>();
  for (const i of order.items) {
    const parts = bundleParts(s, i.productId);
    for (const p of parts.length ? parts : [{ productId: i.productId, qty: 1 }]) units.set(p.productId, (units.get(p.productId) ?? 0) + i.qty * p.qty);
  }
  return units;
}

/** Mirrors _preorders_due: what paid preorders collect within 3 days, or are late to collect. */
function preordersDue(s: Store, productId: string, locationId: string): number {
  const now = new Date();
  return s.orders
    .filter((o) => o.status === 'ready_for_pickup' && o.pickupLocationId === locationId && o.preorder && holdsStock(o.preorder.pickupOn, now))
    .reduce((sum, o) => sum + (preorderUnits(s, o).get(productId) ?? 0), 0);
}

/** Mirrors _preorder_shortage: what the store's lots do not cover; null when they do. */
function preorderShortage(s: Store, order: Order): string | null {
  const locationId = order.pickupLocationId!; // place_preorder always sets the store
  const missing = [...preorderUnits(s, order)]
    .map(([productId, qty]) => ({ name: s.products.find((p) => p.id === productId)?.name ?? '', short: qty - onHand(s, productId, locationId) }))
    .filter((m) => m.short > 0)
    .sort((a, b) => a.name.localeCompare(b.name));
  return missing.length ? missing.map((m) => `${m.name} ${m.short} 份`).join('、') : null;
}

/** Mirrors _hold_preorder_stock: holds the whole order, or nothing. */
function holdPreorderStock(s: Store, order: Order): void {
  if (preorderShortage(s, order)) return;
  for (const [productId, qty] of preorderUnits(s, order)) {
    for (const a of allocateStock(s, productId, order.pickupLocationId!, qty)) s.reservations.push({ orderId: order.id, lotId: a.lot.id, qty: a.qty });
  }
}

/** Mirrors product_availability: a bundle has what its scarcest component allows. */
function availableAt(s: Store, productId: string, locationId: string): number {
  const parts = bundleParts(s, productId);
  if (parts.length > 0) return bundleAvailable(parts, (id) => availableAt(s, id, locationId));
  return Math.max(onHand(s, productId, locationId) - preordersDue(s, productId, locationId), 0);
}

function withStock(s: Store, p: Product): ProductWithStock {
  const byLoc: Record<string, number> = {};
  for (const loc of s.locations) byLoc[loc.id] = availableAt(s, p.id, loc.id);
  // Shoppers can only buy what sits in the pickup store.
  const parts = bundleParts(s, p.id);
  const bundleItems = parts.map((b) => {
    const c = s.products.find((x) => x.id === b.productId)!;
    return { productId: c.id, slug: c.slug, name: c.name, qty: b.qty };
  });
  return {
    ...clone(p),
    available: byLoc[resolveStoreLocationId(s.locations)] ?? 0,
    availableByLocation: byLoc,
    ...(bundleItems.length ? { bundleItems } : {}),
    ...preorderBadge(s, p.id),
  };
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

/** Mirrors the overdue branch of process_pickup_deadlines: refund what goes back on sale. */
function refundOverdue(s: Store, order: Order, now: Date): boolean {
  const value = order.items
    .filter((i) => refundableWhenOverdue(s.products.find((p) => p.id === i.productId)?.storageType ?? 'frozen'))
    .reduce((sum, i) => sum + i.qty * i.unitPrice, 0);
  if (value <= 0 || s.refunds.some((r) => r.orderId === order.id && r.source === 'overdue')) return false;
  s.refunds.push({
    id: randomUUID(),
    orderId: order.id,
    orderNumber: order.number,
    source: 'overdue',
    returnId: null,
    amount: moneyShare(order.total, order.subtotal, value),
    dueAt: refundDueAt(now).toISOString(),
    refundedAt: null,
    refundedBy: null,
    createdAt: now.toISOString(),
  });
  if (order.memberId) {
    refundOrderPoints(s, order, moneyShare(order.pointsUsed, order.subtotal, value), `訂單 ${order.number} 逾期未取，退回常溫商品的折抵點數`, now);
    expireMember(s, order.memberId, now);
    const balance = s.members.find((m) => m.id === order.memberId)?.points ?? 0;
    const claw = Math.min(moneyShare(orderPointsEarned(s, order.id), order.subtotal, value), balance);
    if (claw > 0) addPoints(s, order.memberId, -claw, `訂單 ${order.number} 逾期未取，扣回常溫商品的累積點數`, order.id, { kind: 'clawback', now });
  }
  return true;
}

/** Mirrors _sync_return_refund: the paid share of everything returned so far, minus earlier return refunds. */
function recordReturnRefund(s: Store, order: Order, returnId: string, now: Date): void {
  const priceOf = (productId: string) => order.items.find((i) => i.productId === productId)?.unitPrice ?? 0;
  const value = s.returns
    .filter((r) => r.orderId === order.id)
    .flatMap((r) => r.items)
    .reduce((sum, i) => sum + i.qty * priceOf(i.productId), 0);
  const before = s.refunds.filter((r) => r.orderId === order.id && r.source === 'return').reduce((sum, r) => sum + r.amount, 0);
  s.refunds.push({
    id: randomUUID(),
    orderId: order.id,
    orderNumber: order.number,
    source: 'return',
    returnId,
    amount: Math.max(moneyShare(order.total, order.subtotal, value) - before, 0),
    dueAt: refundDueAt(now).toISOString(),
    refundedAt: null,
    refundedBy: null,
    createdAt: now.toISOString(),
  });
}

function returnedQty(s: Store, orderId: string, productId: string): number {
  return s.returns
    .filter((r) => r.orderId === orderId)
    .flatMap((r) => r.items)
    .filter((i) => i.productId === productId)
    .reduce((sum, i) => sum + i.qty, 0);
}

/** Per-lot quantities already returned, tracked through the disposal pool and restock adjustments. */
const returnedLots = new WeakMap<Store, Map<string, number>>();
function returnedFromLot(s: Store, orderId: string, lotId: string): number {
  return returnedLots.get(s)?.get(`${orderId}:${lotId}`) ?? 0;
}

/** Mirrors _apply_return_item: restock with an adjustment record, or send to the disposal pool. */
function applyReturnItem(
  s: Store,
  r: { returnId: string; order: Order; product: Product; lotId: string | null; qty: number; disposition: 'restock' | 'quarantine'; reason: string; actorId: string; now: Date },
): void {
  if (r.lotId) {
    const byLot = returnedLots.get(s) ?? new Map<string, number>();
    byLot.set(`${r.order.id}:${r.lotId}`, (byLot.get(`${r.order.id}:${r.lotId}`) ?? 0) + r.qty);
    returnedLots.set(s, byLot);
  }
  if (r.disposition === 'restock') {
    const lot = s.lots.find((l) => l.id === r.lotId);
    if (!lot) throw new Error('NO_LOT_TO_RESTOCK');
    lot.qty += r.qty;
    const actor = s.members.find((m) => m.id === r.actorId)?.displayName ?? '門市人員';
    s.adjustments.unshift({ id: randomUUID(), lotId: lot.id, delta: r.qty, reason: `退貨回補（訂單 ${r.order.number}）：${r.reason}`, actor, createdAt: r.now.toISOString() });
    notifyRestocked(s, r.now);
  } else {
    s.disposals.push({
      source: 'return',
      orderId: r.order.id,
      returnId: r.returnId,
      productId: r.product.id,
      lotId: r.lotId,
      qty: r.qty,
      reason: r.reason,
      actorId: r.actorId,
      createdAt: r.now.toISOString(),
    });
  }
}

function release(s: Store, order: Order, now: Date): void {
  s.reservations = s.reservations.filter((r) => r.orderId !== order.id);
  order.status = 'cancelled';
  releaseSlot(s, order);
  releaseCoupon(s, order);
  releasePreorder(s, order);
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

/** 21.1: points an order actually earned (its earn entries), whatever tier it was paid at. Mirrors _order_points_earned. */
function orderPointsEarned(s: Store, orderId: string): number {
  return s.points.filter((p) => p.orderId === orderId && p.kind === 'earn').reduce((sum, p) => sum + p.delta, 0);
}

function memberTier(s: Store, memberId: string): { tier: MemberTier; spend: number } {
  return s.memberTiers[memberId] ?? { tier: 'regular', spend: 0 };
}

/**
 * 21.1: mirrors _refresh_member_tier. Re-works out the tier from source data, so a re-run changes
 * nothing; a change is logged only when the tier actually moves. Returns whether it moved.
 */
function refreshTier(s: Store, memberId: string, reason: string, now: Date): boolean {
  const spend = tierSpend(
    s.orders
      .filter((o) => o.memberId === memberId)
      .map((o) => ({
        total: o.total,
        status: o.status,
        pickedUpAt: o.pickedUpAt ?? null,
        returnRefunds: s.refunds.filter((r) => r.orderId === o.id && r.source === 'return').reduce((sum, r) => sum + r.amount, 0),
      })),
    now,
  );
  const before = memberTier(s, memberId);
  const rule = tierFor(spend);
  s.memberTiers[memberId] = { tier: rule.tier, spend };
  if (before.tier === rule.tier) return false;
  s.tierChanges.unshift({ id: randomUUID(), memberId, fromTier: before.tier, toTier: rule.tier, spend, reason, createdAt: now.toISOString() });
  return true;
}

/** US-04.5: mirrors _grant_birthday_gift. One gift per member per Taipei year, only in the birthday month. */
function grantBirthdayGift(s: Store, memberId: string, now: Date): boolean {
  const b = s.birthdays[memberId];
  const { year, month } = taipeiYearMonth(now);
  if (!b || b.month !== month || s.birthdayGifts.some((g) => g.memberId === memberId && g.year === year)) return false;
  s.birthdayGifts.push({ memberId, year, createdAt: now.toISOString() });
  addPoints(s, memberId, BIRTHDAY_GIFT_POINTS, `${year} 年生日禮`, null, { kind: 'birthday', now });
  notify(s, { id: randomUUID(), memberId, kind: 'birthday_gift', orderId: null, createdAt: now.toISOString() });
  return true;
}

/** 補充 US-14.1: one audit entry; mirrors the triggers in 20261219290000_admin_audit_log.sql. Never edited, except its one review. */
interface AuditRecord {
  id: string;
  createdAt: string;
  actorId: string;
  action: AuditAction;
  targetType: AuditEntry['targetType'];
  targetId: string;
  targetLabel: string;
  amount: number | null;
  before: string | null;
  after: string | null;
  needsReview: boolean;
  reviewedBy: string | null;
  reviewedAt: string | null;
}

function audit(s: Store, e: Omit<AuditRecord, 'id' | 'createdAt' | 'needsReview' | 'reviewedBy' | 'reviewedAt'>): void {
  s.auditLog.push({
    ...e,
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    needsReview: needsSecondReview(e.action, e.amount),
    reviewedBy: null,
    reviewedAt: null,
  });
}

/** 補充 US-14.4: mirrors the is_admin() check in the staff functions; a disabled admin is not one. */
function requireAdmin(s: Store, adminId: string): void {
  const admin = s.members.find((m) => m.id === adminId);
  if (!admin || admin.role !== 'admin' || admin.disabledAt) throw new Error('forbidden');
}
const staffOf = (s: Store) => s.members.map((m) => ({ id: m.id, role: m.role, disabledAt: m.disabledAt ?? null }));

/** 21.14: mirrors _referral_code_for. Each member gets one code, made on first use. */
function referralCode(s: Store, memberId: string): string {
  let code = s.referralCodes[memberId];
  while (!code || Object.entries(s.referralCodes).some(([id, c]) => c === code && id !== memberId)) code = makeReferralCode();
  s.referralCodes[memberId] = code;
  return code;
}

/** 21.14: mirrors _reward_referral. The new member's first pickup rewards both sides once. */
function rewardReferral(s: Store, order: Order, now: Date): void {
  const r = s.referrals.find((x) => x.refereeId === order.memberId && x.status === 'pending');
  if (!r) return;
  r.status = 'rewarded';
  r.orderId = order.id;
  for (const memberId of [r.refereeId, r.referrerId]) {
    addPoints(s, memberId, REFERRAL_POINTS, `推薦好禮（訂單 ${order.number} 取貨）`, null, { kind: 'referral', now });
    notify(s, { id: randomUUID(), memberId, kind: 'referral_reward', orderId: null, createdAt: now.toISOString() });
  }
}

/** 21.14: mirrors _void_referral. A return on the rewarding order takes both rewards back (up to the balance). */
function voidReferral(s: Store, order: Order, now: Date): void {
  const r = s.referrals.find((x) => x.orderId === order.id && x.status === 'rewarded');
  if (!r) return;
  r.status = 'void';
  for (const memberId of [r.refereeId, r.referrerId]) {
    expireMember(s, memberId, now);
    const take = Math.min(REFERRAL_POINTS, s.members.find((m) => m.id === memberId)?.points ?? 0);
    if (take > 0) addPoints(s, memberId, -take, `推薦訂單 ${order.number} 退貨，收回推薦點數`, null, { kind: 'clawback', now });
  }
}

function fulfillPaidOrder(s: Store, order: Order): void {
  order.expiresAt = null;
  const rule = pickupDueFrom(new Date());
  const slotEnd = order.pickupSlot ? slotDayEnd(order.pickupSlot.endsAt) : rule;
  // US-12.1: a preorder's window starts on its pickup date.
  const preorderDue = order.preorder ? pickupDueFrom(new Date(`${order.preorder.pickupOn}T00:00:00+08:00`)) : rule;
  order.pickupDueAt = new Date(Math.max(rule.getTime(), slotEnd.getTime(), preorderDue.getTime())).toISOString();
  order.status = 'ready_for_pickup';
  order.pickupToken = uniquePickupToken(s);
  if (order.memberId) {
    // 21.1: earn at the member's current tier; the ledger keeps the multiplier.
    const rule = tierRule(memberTier(s, order.memberId).tier);
    const earned = tierPointsFor(order.total, rule.multiplierPct);
    const note = rule.multiplierPct > 100 ? `（${rule.label} ${multiplierText(rule.multiplierPct)}）` : '';
    addPoints(s, order.memberId, earned, `訂單 ${order.number} 累點${note}`, order.id);
    if (earned > 0) s.points[0]!.multiplierPct = rule.multiplierPct;
    notify(s, {
      id: randomUUID(),
      memberId: order.memberId,
      kind: 'ready_for_pickup',
      orderId: order.id,
      createdAt: new Date().toISOString(),
    });
  }
}

function resolvePickupOrder(s: Store, token: string, locationId: string): { result: RedeemResult; order?: Order } {
  const matches = s.orders.filter((o) => o.pickupToken === token.trim() && o.pickupLocationId === locationId);
  const order = matches.find((o) => o.status === 'ready_for_pickup') ?? matches[0];
  if (!order) return { result: { status: 'not_found' } };
  if (order.status === 'picked_up') return { result: { status: 'already', order: clone(order) } };
  if (order.status === 'overdue') return { result: { status: 'overdue', order: clone(order) } };
  if (order.status !== 'ready_for_pickup') return { result: { status: 'not_ready', order: clone(order) } };
  const missing = order.preorder ? preorderShortage(s, order) : null;
  if (missing) return { result: { status: 'no_stock', order: clone(order), missing } };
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
    // Mirrors place_order_once: the same checkout sent again gets the order it already placed.
    const placed = input.requestKey ? s.orderRequests.find((r) => r.memberId === input.memberId && r.requestKey === input.requestKey) : undefined;
    if (placed) return { ok: true, order: clone(s.orders.find((o) => o.id === placed.orderId)!) };
    const lines = input.lines.filter((l) => l.qty > 0);
    if (lines.length === 0) return { ok: false, code: 'EMPTY_CART', message: '購物車是空的' };
    const member = s.members.find((m) => m.id === input.memberId);
    if (!member) return { ok: false, code: 'PRODUCT_UNAVAILABLE', message: '請先登入' };

    const invoice = checkInvoice(input.invoice ?? { type: 'member' });
    if (!invoice.ok) return { ok: false, code: 'INVALID_INVOICE', message: invoice.message };

    expireMember(s, member.id, new Date());
    const locationId = resolveStoreLocationId(s.locations);
    let slot: PickupSlot | undefined;
    if (input.slotId) {
      ensureSlots(s, new Date());
      slot = s.slots.find((x) => x.id === input.slotId);
      if (!slot || slot.locationId !== locationId || !slotBookable(slot.startsAt, new Date())) {
        return { ok: false, code: 'SLOT_INVALID', message: '這個取貨時段已無法選擇，請重新選一個' };
      }
      if (slot.booked >= slot.capacity) return { ok: false, code: 'SLOT_FULL', message: '這個取貨時段已額滿，請改選其他時段' };
    }
    const memberCoupon = input.memberCouponId ? s.memberCoupons.find((x) => x.id === input.memberCouponId && x.memberId === member.id) : undefined;
    if (input.memberCouponId && !memberCoupon) return { ok: false, code: 'COUPON_INVALID', message: '找不到這張優惠券' };
    const priced: { product: Product; qty: number }[] = [];
    // Units needed per physical product: plain lines, bundle components and add-ons (mirrors v_need).
    const need = new Map<string, number>();
    const addNeed = (id: string, qty: number) => need.set(id, (need.get(id) ?? 0) + qty);
    let hasMain = false;
    for (const line of lines) {
      const product = s.products.find((p) => p.slug === line.slug);
      if (!product || !product.isActive || product.status !== 'ready') {
        return { ok: false, code: 'PRODUCT_UNAVAILABLE', message: '有商品已下架，請回購物車確認', slug: line.slug };
      }
      const remaining = availableAt(s, product.id, locationId);
      const parts = bundleParts(s, product.id);
      if (remaining < line.qty) {
        return {
          ok: false,
          code: 'OUT_OF_STOCK',
          message: parts.length ? `${product.name}的組成商品門市庫存不足，目前剩 ${remaining} 組` : `${product.name}門市庫存不足，目前剩 ${remaining} 份`,
          slug: product.slug,
          remaining,
        };
      }
      if (parts.length) for (const b of parts) addNeed(b.productId, b.qty * line.qty);
      else addNeed(product.id, line.qty);
      if (!s.addons.some((a) => a.productId === product.id && a.isActive)) hasMain = true;
      priced.push({ product, qty: line.qty });
    }

    // US-12.2: add-ons at the add-on price up to the limit; they need a main product.
    const addons: { product: Product; qty: number; addonUnits: number; saving: number }[] = [];
    for (const line of mergeAddonLines(input.addons ?? [])) {
      const product = s.products.find((p) => p.slug === line.slug);
      const offer = product ? s.addons.find((a) => a.productId === product.id && a.isActive) : undefined;
      if (!product || !offer || !product.isActive || product.status !== 'ready') {
        return { ok: false, code: 'ADDON_INVALID', message: '這項加購已結束，請重新整理', slug: line.slug };
      }
      if (!hasMain) return { ok: false, code: 'ADDON_NEEDS_MAIN', message: '加購品要搭配主商品一起買，請先把主商品加入購物車' };
      addNeed(product.id, line.qty);
      addons.push({ product, qty: line.qty, ...addonSplit(line.qty, offer, product.price) });
    }
    for (const [productId, qty] of need) {
      const remaining = availableAt(s, productId, locationId);
      if (remaining < qty) {
        const p = s.products.find((x) => x.id === productId)!;
        return { ok: false, code: 'OUT_OF_STOCK', message: `${p.name}門市庫存不足，目前剩 ${remaining} 份`, slug: p.slug, remaining };
      }
    }

    // Spec 6.3: the promotion worth most, applied before the coupon; a gift only while its stock lasts.
    const promoLines: PromoLine[] = priced.map((p) => ({ productId: p.product.id, unitPrice: p.product.price, qty: p.qty, category: p.product.category }));
    const promo = promotionFor(s, promoLines, need, locationId, new Date()).applied;

    let discount = 0;
    if (memberCoupon) {
      const wallet = withCoupon(s, memberCoupon);
      const couponLines = priced.map((p) => ({ unitPrice: p.product.price, qty: p.qty, category: p.product.category }));
      const block = couponBlock(wallet, couponLines, new Date());
      if (block) {
        const message =
          block === 'used'
            ? '這張優惠券已經使用過了'
            : block === 'min_subtotal'
              ? `這張優惠券要消費滿 NT$${wallet.coupon.minSubtotal} 才能使用`
              : block === 'no_eligible_items'
                ? '購物車裡沒有這張優惠券適用的商品'
                : block === 'inactive' || block === 'expired' || block === 'not_started'
                  ? '這張優惠券不在使用期間內'
                  : COUPON_BLOCK_LABEL[block];
        return { ok: false, code: 'COUPON_INVALID', message };
      }
      discount = couponDiscount(wallet.coupon, eligibleAmount(wallet.coupon, couponLines));
    }

    const quote = computeQuote({
      lines: [...priced, ...addons].map((p) => ({ unitPrice: p.product.price, qty: p.qty })),
      pointsBalance: member.points,
      usePoints: input.usePoints,
      promotionDiscount: promo?.discount ?? 0,
      addonDiscount: addons.reduce((n, a) => n + a.saving, 0),
      discount,
    });

    const id = randomUUID();
    if (slot) slot.booked += 1;
    if (memberCoupon) Object.assign(memberCoupon, { status: 'used', orderId: id, usedAt: new Date().toISOString() });
    for (const [productId, qty] of need) {
      for (const allocation of allocateStock(s, productId, locationId, qty)) {
        s.reservations.push({ orderId: id, lotId: allocation.lot.id, qty: allocation.qty });
      }
    }
    if (promo?.gift) {
      for (const allocation of allocateStock(s, promo.gift.productId, locationId, promo.gift.qty)) {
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
      promotionTitle: promo?.promotion.title ?? null,
      promotionDiscount: quote.promotionDiscount,
      gifts: promo?.gift ? [promo.gift] : [],
      addonDiscount: quote.addonDiscount,
      discount: quote.discount,
      total: quote.total,
      pickupLocationId: locationId,
      pickupToken: null,
      pickedUpAt: null,
      pickupDueAt: null,
      pickupSlot: slot ? slotRef(slot) : null,
      invoice: invoice.invoice,
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + PAYMENT_HOLD_MINUTES * 60_000).toISOString(),
      termsVersion: input.termsVersion ?? null,
      termsAcceptedAt: input.termsVersion ? now.toISOString() : null,
      items: orderItems(s, priced, addons),
    };
    s.orders.unshift(order);
    if (input.requestKey) s.orderRequests.push({ memberId: member.id, requestKey: input.requestKey, orderId: id });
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
    audit(s, { actorId: staff.id, action: 'payment_confirmed', targetType: 'order', targetId: verified.order.id, targetLabel: verified.order.number, amount: c.amount, before: null, after: null });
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
    releaseSlot(s, order);
    releaseCoupon(s, order);
    releasePreorder(s, order);
    refundOrderPoints(s, order, order.pointsUsed, `訂單 ${order.number} 取消，退回折抵點數`, new Date());
    return { ok: true, alreadyCancelled: false };
  },

  async listPickupSlots(locationId) {
    const s = db();
    const now = new Date();
    sweepExpired(s, now);
    ensureSlots(s, now);
    return clone(s.slots.filter((x) => x.locationId === locationId && slotBookable(x.startsAt, now)));
  },

  async reschedulePickup(orderId, memberId, slotId): Promise<RescheduleResult> {
    const s = db();
    const now = new Date();
    sweepExpired(s, now);
    const order = s.orders.find((o) => o.id === orderId && o.memberId === memberId);
    if (!order) return { ok: false, reason: 'NOT_FOUND' };
    if (
      (order.status !== 'pending_payment' && order.status !== 'ready_for_pickup') ||
      (order.pickupDueAt && new Date(order.pickupDueAt) <= now)
    ) {
      return { ok: false, reason: 'NOT_CHANGEABLE' };
    }
    if (order.pickupSlot?.id === slotId) return { ok: true, alreadyThere: true };
    const target = s.slots.find((x) => x.id === slotId);
    if (
      !target ||
      target.locationId !== order.pickupLocationId ||
      !slotBookable(target.startsAt, now) ||
      (order.pickupDueAt && new Date(target.endsAt) > new Date(order.pickupDueAt))
    ) {
      return { ok: false, reason: 'SLOT_INVALID' };
    }
    if (target.booked >= target.capacity) return { ok: false, reason: 'SLOT_FULL' };
    releaseSlot(s, order);
    target.booked += 1;
    order.pickupSlot = slotRef(target);
    return { ok: true, alreadyThere: false };
  },

  async ensurePickupSlots(now = new Date()) {
    return ensureSlots(db(), now);
  },

  async listStockAlerts(now = new Date()) {
    return stockAlerts(db(), now);
  },

  async raiseStockAlerts(now = new Date()) {
    const s = db();
    let added = 0;
    for (const a of stockAlerts(s, now)) {
      const key = `${a.kind}:${a.productId}:${a.lotId ?? ''}:${a.level}`;
      if (s.alertLog.some((x) => x.key === key)) continue;
      s.alertLog.unshift({ id: randomUUID(), key, kind: a.kind, level: a.level, productName: a.productName, lotNo: a.lotNo, qty: a.qty, expiresOn: a.expiresOn, createdAt: now.toISOString() });
      added += 1;
    }
    return added;
  },

  async listStockAlertLog(limit = 50) {
    return db().alertLog.slice(0, limit).map(({ key: _key, ...e }) => {
      void _key;
      return clone(e);
    });
  },

  async listSafetyStock() {
    const s = db();
    return s.products.filter((p) => p.isActive).map((p) => ({ slug: p.slug, name: p.name, safetyStock: s.safetyStock.get(p.id) ?? DEFAULT_SAFETY_STOCK }));
  },

  async setSafetyStock(slug, qty, staffId) {
    const s = db();
    const staff = s.members.find((m) => m.id === staffId);
    // Mirrors set_safety_stock: admins only.
    if (!staff || staff.role !== 'admin') throw new Error('forbidden');
    if (!Number.isInteger(qty) || qty < 0 || qty > 9999) return { ok: false as const, message: '安全庫存要是 0 到 9999 的整數' };
    const p = s.products.find((x) => x.slug === slug);
    if (!p) return { ok: false as const, message: '找不到這個商品' };
    s.safetyStock.set(p.id, qty);
    return { ok: true as const };
  },

  async listGiftBoxes() {
    const s = db();
    sweepExpired(s);
    return s.products.filter((p) => p.isActive).flatMap((p) => giftBox(s, p) ?? []);
  },

  async getGiftBox(slug) {
    const s = db();
    sweepExpired(s);
    const p = s.products.find((x) => x.slug === slug);
    return p ? giftBox(s, p) : null;
  },

  async submitGiftRequest(input): Promise<GiftRequestResult> {
    const s = db();
    const view = (r: Store['giftRequests'][number], already: boolean): GiftRequestResult => ({
      ok: true,
      already,
      number: r.number,
      wantedOn: r.wantedOn,
      qty: r.qty,
      subtotal: r.subtotal,
    });
    const existing = s.giftRequests.find((r) => r.requestKey === input.requestKey);
    if (existing) return view(existing, true);
    if (input.requestKey.length < 8 || input.requestKey.length > 64) return { ok: false, code: 'INVALID', message: '請重新整理頁面後再送出' };
    const product = s.products.find((p) => p.slug === input.productSlug);
    const box = product ? giftBox(s, product) : null;
    if (!product || !box) return { ok: false, code: 'NOT_AVAILABLE', message: '這款禮盒目前不能訂購' };
    const now = new Date();
    const problem =
      giftOrderable(product) ??
      checkGiftQty(input.qty, box.minOrderQty, box.supply) ??
      checkGiftDate(input.wantedOn, box.leadDays, now) ??
      checkGiftContact(input.contactName, input.contactPhone);
    if (problem) return { ok: false, ...problem };
    const qty = Number(input.qty.trim());
    const seq = String(s.giftRequests.length + 1).padStart(4, '0');
    const request = {
      id: randomUUID(),
      number: `GB${taipeiDate(now).replaceAll('-', '')}${seq}`,
      requestKey: input.requestKey,
      productId: product.id,
      memberId: input.memberId,
      productName: product.name,
      qty,
      unitPrice: product.price,
      subtotal: qty * product.price,
      wantedOn: input.wantedOn,
      contactName: input.contactName.trim(),
      contactPhone: input.contactPhone,
      note: input.note.trim().slice(0, 300),
      status: 'pending' as const,
      createdAt: now.toISOString(),
    };
    s.giftRequests.unshift(request);
    return view(request, false);
  },

  async listGiftRequests() {
    return db().giftRequests.map(({ requestKey: _k, productId: _p, memberId: _m, ...r }) => {
      void _k;
      void _p;
      void _m;
      return clone(r);
    });
  },

  async setGiftRequestStatus(number, status, staffId) {
    const s = db();
    const staff = s.members.find((m) => m.id === staffId);
    // Mirrors set_gift_request_status: store staff and admins only.
    if (!staff || staff.role === 'customer') throw new Error('forbidden');
    const r = s.giftRequests.find((x) => x.number === number);
    if (!r) return { ok: false, reason: 'NOT_FOUND' as const };
    if (r.status !== 'pending') return { ok: false, reason: 'NOT_PENDING' as const };
    r.status = status;
    return { ok: true };
  },

  async saveTraceRecord(input): Promise<SaveTraceResult> {
    const s = db();
    const staff = s.members.find((m) => m.id === input.staffId);
    // Mirrors save_trace_record: admins only.
    if (!staff || staff.role !== 'admin') throw new Error('forbidden');
    const product = s.products.find((p) => p.slug === input.productSlug);
    if (!product) return { ok: false, code: 'PRODUCT_NOT_FOUND', message: '找不到這個商品' };
    const lotNo = normalizeLot(input.lotNo);
    if (!s.lots.some((l) => l.productId === product.id && l.lotNo.toUpperCase() === lotNo)) {
      return { ok: false, code: 'LOT_NOT_FOUND', message: `${product.name}沒有批號 ${lotNo}，請先在庫存建立這個批號` };
    }
    if (!input.origin.trim() || !input.supplier.trim()) return { ok: false, code: 'INVALID', message: '請填寫產地與供應商' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.receivedOn) || input.receivedOn > taipeiToday(new Date())) {
      return { ok: false, code: 'INVALID', message: '驗收日期要是今天或以前的日期' };
    }
    if (input.document) {
      const bad = checkTraceDocument({ name: input.document.name, type: input.document.type, size: input.document.bytes.byteLength });
      if (bad) return { ok: false, code: 'UPLOAD_FAILED', message: bad };
    }
    const existing = s.traces.find((t) => t.productId === product.id && t.lotNo === lotNo);
    if (!existing && !input.document) return { ok: false, code: 'DOCUMENT_REQUIRED', message: '請上傳檢驗證明或產銷履歷檔案' };
    const now = new Date().toISOString();
    const fields = {
      origin: input.origin.trim(),
      supplier: input.supplier.trim(),
      receivedOn: input.receivedOn,
      allergens: input.allergens.map((a) => a.trim()).filter(Boolean),
      published: input.published,
      updatedAt: now,
    };
    if (existing) {
      Object.assign(existing, fields);
      if (input.document) Object.assign(existing, { document: input.document, documentName: input.document.name, documentType: input.document.type as TraceDocType });
      return { ok: true, id: existing.id };
    }
    const id = randomUUID();
    s.traces.push({ id, productId: product.id, lotNo, ...fields, document: input.document!, documentName: input.document!.name, documentType: input.document!.type });
    return { ok: true, id };
  },

  async listTraceRecords() {
    const s = db();
    return s.traces.map((t) => traceView(s, t)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },

  async findPublishedTrace(productSlug, lotNo) {
    const s = db();
    const product = s.products.find((p) => p.slug === productSlug);
    const t = product && s.traces.find((x) => x.productId === product.id && x.lotNo === normalizeLot(lotNo) && x.published);
    return t ? traceView(s, t) : null;
  },

  async getTraceDocument(recordId): Promise<TraceDocument | null> {
    const t = db().traces.find((x) => x.id === recordId && x.published);
    return t ? { kind: 'bytes', name: t.document.name, type: t.document.type, bytes: t.document.bytes } : null;
  },

  async listNotificationDeliveries(opts) {
    const s = db();
    return s.deliveries
      .filter((d) => !opts?.status || d.status === opts.status)
      .slice(0, opts?.limit ?? 100)
      .map((d): NotificationDelivery => {
        const n = s.notifications.find((x) => x.id === d.notificationId)!;
        return {
          ...clone(d),
          memberId: n.memberId,
          memberName: s.members.find((m) => m.id === n.memberId)?.displayName || '會員',
          kind: n.kind,
          orderId: n.orderId,
          orderNumber: s.orders.find((o) => o.id === n.orderId)?.number ?? null,
        };
      });
  },

  async retryNotificationDelivery(id, staffId): Promise<RetryDeliveryResult> {
    const s = db();
    const staff = s.members.find((m) => m.id === staffId);
    // Mirrors retry_notification_delivery: store staff and admins only.
    if (!staff || staff.role === 'customer') throw new Error('forbidden');
    const d = s.deliveries.find((x) => x.id === id);
    if (!d) return { ok: false, reason: 'NOT_FOUND' };
    if (d.status === 'pending') return { ok: true, already: true };
    if (d.status === 'sent') return { ok: false, reason: 'ALREADY_SENT' };
    Object.assign(d, { status: 'pending', attempts: 0, nextAttemptAt: new Date().toISOString() });
    return { ok: true, already: false };
  },

  async claimNotificationDeliveries(limit, now = new Date()): Promise<ClaimedDelivery[]> {
    const s = db();
    const due = s.deliveries
      .filter((d) => d.status === 'pending' && d.nextAttemptAt && new Date(d.nextAttemptAt) <= now)
      .sort((a, b) => a.nextAttemptAt!.localeCompare(b.nextAttemptAt!))
      .slice(0, Math.max(limit, 0));
    return due.map((d) => {
      d.attempts += 1;
      d.nextAttemptAt = new Date(now.getTime() + CLAIM_LEASE_MIN * 60_000).toISOString();
      const n = s.notifications.find((x) => x.id === d.notificationId)!;
      return {
        id: d.id,
        kind: n.kind,
        lineUserId: s.members.find((m) => m.id === n.memberId)?.lineUserId ?? null,
        orderId: n.orderId,
        orderNumber: s.orders.find((o) => o.id === n.orderId)?.number ?? null,
        productSlug: n.productSlug ?? null,
        attempts: d.attempts,
      };
    });
  },

  async recordNotificationDelivery(id, outcome, now = new Date()) {
    const d = db().deliveries.find((x) => x.id === id);
    if (!d) return 'not_found';
    if (d.status !== 'pending') return d.status;
    if (outcome.status === 'sent') {
      Object.assign(d, { status: 'sent', sentAt: now.toISOString(), lastError: null, nextAttemptAt: null });
    } else if (outcome.status === 'skipped') {
      Object.assign(d, { status: 'skipped', lastError: outcome.error, nextAttemptAt: null });
    } else {
      const next = afterFailure(d.attempts, now);
      Object.assign(d, next.status === 'failed'
        ? { status: 'failed', lastError: outcome.error, nextAttemptAt: null }
        : { lastError: outcome.error, nextAttemptAt: next.nextAttemptAt.toISOString() });
    }
    return d.status;
  },

  async listInboxReads(staffId) {
    return [...(db().inboxReads[staffId] ?? [])];
  },

  async markInboxRead(staffId, keys) {
    const s = db();
    s.inboxReads[staffId] = [...new Set([...(s.inboxReads[staffId] ?? []), ...keys.filter((k) => k.length > 0 && k.length <= 120)])];
  },

  async listStaff() {
    return db()
      .members.filter((m) => m.role !== 'customer')
      .map((m) => ({ id: m.id, phone: m.phone, displayName: m.displayName, role: m.role as StaffMember['role'], disabledAt: m.disabledAt ?? null }))
      .sort((a, b) => Number(Boolean(a.disabledAt)) - Number(Boolean(b.disabledAt)) || a.phone.localeCompare(b.phone));
  },

  async addStaff(phone, role, adminId) {
    const s = db();
    requireAdmin(s, adminId);
    const normalized = normalizeTwPhone(phone);
    if (!normalized) return { ok: false as const, message: STAFF_ERRORS.INVALID_PHONE };
    const existing = s.members.find((m) => m.phone === normalized);
    if (existing && existing.role !== 'customer') return { ok: false as const, message: STAFF_ERRORS.ALREADY_STAFF };
    const id = existing?.id ?? demoUpsertMember(normalized).id;
    const member = s.members.find((m) => m.id === id)!;
    const before = member.role;
    member.role = role;
    member.disabledAt = null;
    audit(s, { actorId: adminId, action: 'role_changed', targetType: 'member', targetId: member.id, targetLabel: member.phone, amount: null, before, after: role });
    return { ok: true as const };
  },

  async setStaffRole(memberId, role, adminId) {
    const s = db();
    requireAdmin(s, adminId);
    const member = s.members.find((m) => m.id === memberId && m.role !== 'customer');
    if (!member) return { ok: false as const, message: STAFF_ERRORS.NOT_FOUND };
    if (member.role === 'admin' && role !== 'admin' && !member.disabledAt && otherActiveAdmins(staffOf(s), member.id) === 0) {
      return { ok: false as const, message: STAFF_ERRORS.LAST_ADMIN_DEMOTE };
    }
    if (member.role === role) return { ok: true as const };
    audit(s, { actorId: adminId, action: 'role_changed', targetType: 'member', targetId: member.id, targetLabel: member.phone, amount: null, before: member.role, after: role });
    member.role = role;
    return { ok: true as const };
  },

  async setStaffDisabled(memberId, disabled, adminId) {
    const s = db();
    requireAdmin(s, adminId);
    if (disabled && memberId === adminId) return { ok: false as const, message: STAFF_ERRORS.SELF_DISABLE };
    const member = s.members.find((m) => m.id === memberId && m.role !== 'customer');
    if (!member) return { ok: false as const, message: STAFF_ERRORS.NOT_FOUND };
    if (disabled && member.role === 'admin' && !member.disabledAt && otherActiveAdmins(staffOf(s), member.id) === 0) {
      return { ok: false as const, message: STAFF_ERRORS.LAST_ADMIN_DISABLE };
    }
    if (Boolean(member.disabledAt) === disabled) return { ok: true as const };
    member.disabledAt = disabled ? new Date().toISOString() : null;
    audit(s, { actorId: adminId, action: 'role_changed', targetType: 'member', targetId: member.id, targetLabel: member.phone, amount: null, before: member.role, after: disabled ? '已停用' : '已啟用' });
    return { ok: true as const };
  },

  async listAuditLog() {
    const s = db();
    const name = (id: string | null) => (id ? (s.members.find((m) => m.id === id)?.displayName || '員工') : null);
    return s.auditLog
      .map((r) => ({
        id: r.id,
        createdAt: r.createdAt,
        actorId: r.actorId,
        actorName: name(r.actorId) ?? '員工',
        action: r.action,
        targetType: r.targetType,
        targetId: r.targetId,
        targetLabel: r.targetLabel,
        amount: r.amount,
        before: r.before,
        after: r.after,
        needsReview: r.needsReview,
        reviewedByName: name(r.reviewedBy),
        reviewedAt: r.reviewedAt,
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async reviewAuditEntry(id, adminId) {
    const s = db();
    if (s.members.find((m) => m.id === adminId)?.role !== 'admin') throw new Error('forbidden');
    const r = s.auditLog.find((x) => x.id === id);
    if (!r || !r.needsReview) return { ok: false as const, message: '這筆紀錄不需要覆核' };
    if (r.reviewedAt) return { ok: true as const, already: true };
    if (r.actorId === adminId) return { ok: false as const, message: '要由另一位管理者覆核，不能覆核自己的操作' };
    r.reviewedBy = adminId;
    r.reviewedAt = new Date().toISOString();
    return { ok: true as const, already: false };
  },

  async findMemberByLine(lineUserId) {
    const m = db().members.find((x) => x.lineUserId === lineUserId);
    return m ? clone(m) : null;
  },

  async bindLine(memberId, lineUserId) {
    const s = db();
    const member = s.members.find((m) => m.id === memberId);
    if (!member) throw new Error('member not found');
    if (s.members.some((m) => m.lineUserId === lineUserId && m.id !== memberId)) return { ok: false as const, code: 'LINE_TAKEN' as const };
    if (member.lineUserId && member.lineUserId !== lineUserId) return { ok: false as const, code: 'HAS_OTHER_LINE' as const };
    member.lineUserId = lineUserId;
    return { ok: true as const };
  },

  async getReferral(memberId) {
    const s = db();
    const entered = s.referrals.find((r) => r.refereeId === memberId);
    return {
      code: referralCode(s, memberId),
      canEnter: !entered && !s.orders.some((o) => o.memberId === memberId),
      entered: entered ? { status: entered.status } : null,
      friendsRewarded: s.referrals.filter((r) => r.referrerId === memberId && r.status === 'rewarded').length,
    };
  },

  async applyReferralCode(memberId, code) {
    const s = db();
    const fail = (c: keyof typeof REFERRAL_ERRORS) => ({ ok: false as const, code: c, message: REFERRAL_ERRORS[c] });
    const wanted = normalizeReferralCode(code);
    const referrerId = Object.entries(s.referralCodes).find(([, c]) => c === wanted)?.[0];
    if (!wanted || !referrerId) return fail('NOT_FOUND');
    if (referrerId === memberId) return fail('SELF');
    if (s.referrals.some((r) => r.refereeId === memberId)) return fail('ALREADY_USED');
    if (s.orders.some((o) => o.memberId === memberId)) return fail('ALREADY_ORDERED');
    s.referrals.push({ refereeId: memberId, referrerId, status: 'pending', orderId: null, createdAt: new Date().toISOString() });
    return { ok: true as const };
  },

  async getBirthday(memberId) {
    const s = db();
    const b = s.birthdays[memberId];
    const { year } = taipeiYearMonth(new Date());
    return {
      month: b?.month ?? null,
      day: b?.day ?? null,
      changesLeft: b ? Math.max(BIRTHDAY_CHANGES_ALLOWED - b.changesUsed, 0) : BIRTHDAY_CHANGES_ALLOWED,
      giftedThisYear: s.birthdayGifts.some((g) => g.memberId === memberId && g.year === year),
    };
  },

  async setBirthday(memberId, month, day) {
    const s = db();
    if (!validBirthday(month, day)) return { ok: false, code: 'INVALID', message: '請選擇正確的月份與日期' };
    const b = s.birthdays[memberId];
    if (b && b.month === month && b.day === day) return { ok: true, gifted: false };
    if (b && b.changesUsed >= BIRTHDAY_CHANGES_ALLOWED) return { ok: false, code: 'LOCKED', message: '生日只能修改一次，已無法再修改' };
    s.birthdays[memberId] = { month, day, changesUsed: b ? b.changesUsed + 1 : 0 };
    return { ok: true, gifted: grantBirthdayGift(s, memberId, new Date()) };
  },

  async grantBirthdayGifts(now = new Date()) {
    const s = db();
    return Object.keys(s.birthdays).filter((id) => grantBirthdayGift(s, id, now)).length;
  },

  async getMemberTier(memberId) {
    const s = db();
    const { tier, spend } = memberTier(s, memberId);
    const rule = tierRule(tier);
    const next = nextTier(spend);
    return {
      tier,
      label: rule.label,
      multiplierPct: rule.multiplierPct,
      spend,
      next: next ? { tier: next.rule.tier, label: next.rule.label, multiplierPct: next.rule.multiplierPct, need: next.need } : null,
      changes: s.tierChanges
        .filter((c) => c.memberId === memberId)
        .map((c) => ({ id: c.id, fromTier: c.fromTier, toTier: c.toTier, spend: c.spend, reason: c.reason, createdAt: c.createdAt })),
    };
  },

  async refreshMemberTiers(now = new Date()) {
    const s = db();
    return s.members.filter((m) => refreshTier(s, m.id, '每日重算（近 12 個月）', now)).length;
  },

  async previewLotRecall(lotNo) {
    const s = db();
    const key = recallKey(lotNo);
    const lots = s.lots.filter((l) => l.lotNo.toUpperCase() === key);
    if (!key || lots.length === 0) return null;
    const recall = s.recalls.find((r) => r.key === key);
    return {
      lotNo: lots[0]!.lotNo,
      productName: s.products.find((p) => p.id === lots[0]!.productId)?.name ?? '',
      orders: recallOrders(s, lots.map((l) => l.id)),
      recall: recall ? publicRecall(recall) : null,
    };
  },

  async recallLot(lotNo, reason, adminId) {
    const s = db();
    const admin = s.members.find((m) => m.id === adminId);
    if (admin?.role !== 'admin') return { ok: false, code: 'FORBIDDEN', message: '只有管理者可以執行召回' };
    const why = reason.trim();
    if (why.length < 2 || why.length > 200) return { ok: false, code: 'INVALID', message: '請寫明召回原因（2～200 字）' };
    const key = recallKey(lotNo);
    const existing = s.recalls.find((r) => r.key === key);
    if (existing) return { ok: true, recall: publicRecall(existing), already: true };
    const lots = s.lots.filter((l) => l.lotNo.toUpperCase() === key);
    if (!key || lots.length === 0) return { ok: false, code: 'NOT_FOUND', message: '查無此批號' };
    const orders = recallOrders(s, lots.map((l) => l.id));
    if (orders.length === 0) return { ok: false, code: 'NO_ORDERS', message: '這個批號沒有已取貨的訂單' };

    const now = new Date().toISOString();
    for (const l of lots) l.recalledAt = now;
    // Stop shipping: move open orders' reservations to other lots of the same product and store.
    let moved = 0;
    const short = new Set<string>();
    for (const r of s.reservations.filter((x) => lots.some((l) => l.id === x.lotId))) {
      const lot = lots.find((l) => l.id === r.lotId)!;
      s.reservations = s.reservations.filter((x) => x !== r);
      let left = r.qty;
      for (const a of allocateStock(s, lot.productId, lot.locationId, r.qty)) {
        s.reservations.push({ orderId: r.orderId, lotId: a.lot.id, qty: a.qty });
        left -= a.qty;
      }
      if (left > 0) {
        s.reservations.push({ orderId: r.orderId, lotId: r.lotId, qty: left });
        short.add(r.orderId);
      } else moved += 1;
    }
    const recall: Store['recalls'][number] = {
      id: randomUUID(),
      key,
      lotNo: lots[0]!.lotNo,
      productName: orders[0]!.productName,
      reason: why,
      recalledBy: adminId,
      recalledByName: admin.displayName || '管理者',
      ordersCount: orders.length,
      membersNotified: 0,
      reservationsMoved: moved,
      ordersShort: short.size,
      createdAt: now,
    };
    // One notice per member, linked to their latest order with the lot.
    const latest = new Map<string, string>();
    for (const o of orders) {
      const memberId = s.orders.find((x) => x.id === o.orderId)!.memberId;
      if (memberId) latest.set(memberId, o.orderId);
    }
    for (const [memberId, orderId] of latest) notify(s, { id: randomUUID(), memberId, kind: 'lot_recall', orderId, createdAt: now });
    recall.membersNotified = latest.size;
    s.recalls.unshift(recall);
    return { ok: true, recall: publicRecall(recall), already: false };
  },

  async listLotRecalls() {
    return db().recalls.map(publicRecall);
  },

  async hasRestockRequest(memberId, productId) {
    return db().restockRequests.some((r) => r.memberId === memberId && r.productId === productId);
  },

  async setRestockRequest(memberId, productId, on) {
    const s = db();
    if (!on) {
      s.restockRequests = s.restockRequests.filter((r) => !(r.memberId === memberId && r.productId === productId));
      return { ok: true };
    }
    if (s.restockRequests.some((r) => r.memberId === memberId && r.productId === productId)) return { ok: true };
    const p = s.products.find((x) => x.id === productId);
    if (!p || !p.isActive) return { ok: false, message: '這項商品目前沒有販售' };
    s.restockRequests.push({ memberId, productId, createdAt: new Date().toISOString() });
    return { ok: true };
  },

  async notifyRestocked() {
    const s = db();
    sweepExpired(s);
    return notifyRestocked(s);
  },

  async listFavorites(memberId) {
    const s = db();
    sweepExpired(s);
    return s.favorites
      .filter((f) => f.memberId === memberId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .flatMap((f) => {
        const p = s.products.find((x) => x.id === f.productId);
        return p ? [{ product: withStock(s, p), favoritedAt: f.createdAt }] : [];
      });
  },

  async setFavorite(memberId, productId, on) {
    const s = db();
    const has = s.favorites.some((f) => f.memberId === memberId && f.productId === productId);
    if (!on) {
      s.favorites = s.favorites.filter((f) => !(f.memberId === memberId && f.productId === productId));
      return { ok: true };
    }
    if (has) return { ok: true };
    const p = s.products.find((x) => x.id === productId);
    if (!p || !p.isActive) return { ok: false, message: '這項商品目前沒有販售，不能收藏' };
    s.favorites.push({ memberId, productId, createdAt: new Date().toISOString() });
    return { ok: true };
  },

  async listMemberTickets(memberId) {
    const s = db();
    return s.tickets
      .filter((t) => t.memberId === memberId)
      .map((t) => publicTicket(t))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async redeemTicket(code, staffId, commit): Promise<TicketLookup> {
    const s = db();
    const staff = s.members.find((m) => m.id === staffId);
    // Mirrors redeem_ticket: store staff and admins only.
    if (!staff || staff.role === 'customer') throw new Error('forbidden');
    const normalized = normalizeTicketCode(code);
    const t = normalized ? s.tickets.find((x) => x.code === normalized) : undefined;
    if (!t) return { status: 'not_found' };
    const { state } = ticketState(t, new Date());
    const status = state === 'used' ? 'already' : state === 'upcoming' ? 'not_started' : state === 'invalid' ? 'expired' : 'ok';
    if (status === 'ok' && commit) Object.assign(t, { status: 'used', usedAt: new Date().toISOString(), usedBy: staffId });
    return { status, ticket: publicTicket(t), memberName: s.members.find((m) => m.id === t.memberId)?.displayName ?? '' };
  },

  async issueTicket(input): Promise<IssueTicketResult> {
    const s = db();
    const admin = s.members.find((m) => m.id === input.staffId);
    // Mirrors issue_ticket: admins only.
    if (!admin || admin.role !== 'admin') throw new Error('forbidden');
    const title = input.title.trim();
    const description = input.description.trim();
    if ([...title].length < 1 || [...title].length > 40 || [...description].length > 200) return { ok: false, message: '名稱 1～40 字、說明最多 200 字' };
    const now = new Date();
    const ends = new Date(input.endsAt);
    if (Number.isNaN(ends.getTime()) || ends <= now) return { ok: false, message: '到期時間要晚於現在與開始時間' };
    const phone = input.phone?.trim();
    const to = s.members.filter((m) => m.role === 'customer' && (!phone || m.phone === phone));
    if (to.length === 0) return { ok: false, message: '找不到這個手機號碼的會員' };
    for (const m of to) {
      let code: string;
      do code = `RD${String(randomInt(0, 1_000_000)).padStart(6, '0')}`;
      while (s.tickets.some((t) => t.code === code));
      s.tickets.push({
        id: randomUUID(),
        memberId: m.id,
        code,
        title,
        description,
        startsAt: now.toISOString(),
        endsAt: ends.toISOString(),
        status: 'available',
        usedAt: null,
        createdAt: now.toISOString(),
        usedBy: null,
      });
    }
    return { ok: true, issued: to.length };
  },

  async listReviews(filter = {}) {
    const s = db();
    const rows = s.reviews
      .filter(
        (r) =>
          (filter.includeHidden || !r.isHidden) &&
          (!filter.productId || r.productId === filter.productId) &&
          (!filter.orderId || r.orderId === filter.orderId) &&
          (!filter.memberId || r.memberId === filter.memberId),
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, filter.limit ?? 200);
    return rows.map((r) => {
      const p = s.products.find((x) => x.id === r.productId);
      return { ...structuredClone(r), productSlug: p?.slug ?? '', productName: p?.name ?? '' };
    });
  },

  async submitReview(input): Promise<SubmitReviewResult> {
    const s = db();
    const fail = (code: Extract<SubmitReviewResult, { ok: false }>['code']): SubmitReviewResult => ({ ok: false, code, message: REVIEW_ERROR[code] });
    // Mirrors submit_review: someone else's order looks like a missing one.
    const order = s.orders.find((o) => o.id === input.orderId);
    if (!order || order.memberId !== input.memberId) return fail('NOT_FOUND');
    if (!canReview(order.status)) return fail('NOT_PICKED_UP');
    if (!order.items.some((i) => i.productId === input.productId)) return fail('NOT_IN_ORDER');
    const checked = checkReviewInput(input.rating, input.body);
    if (!checked.ok) return fail(checked.code);
    const now = new Date().toISOString();
    const existing = s.reviews.find((r) => r.orderId === input.orderId && r.productId === input.productId);
    if (existing) {
      // Editing never un-hides a review staff hid.
      Object.assign(existing, { rating: checked.rating, body: checked.body, updatedAt: now });
      return { ok: true, id: existing.id, created: false };
    }
    const member = s.members.find((m) => m.id === input.memberId);
    const id = randomUUID();
    s.reviews.push({
      id,
      orderId: input.orderId,
      productId: input.productId,
      memberId: input.memberId,
      authorLabel: authorLabel(member?.displayName),
      rating: checked.rating,
      body: checked.body,
      isHidden: false,
      hiddenReason: null,
      reply: null,
      repliedAt: null,
      createdAt: now,
      updatedAt: now,
    });
    return { ok: true, id, created: true };
  },

  async moderateReview(input) {
    const s = db();
    const staff = s.members.find((m) => m.id === input.staffId);
    // Mirrors moderate_review: store staff and admins only.
    if (!staff || staff.role === 'customer') throw new Error('forbidden');
    const reply = input.reply.trim() || null;
    const reason = input.reason.trim() || null;
    if ((reply && [...reply].length > REPLY_MAX_LENGTH) || (reason && [...reason].length > HIDE_REASON_MAX_LENGTH)) {
      return { ok: false, message: '回覆最多 300 字、隱藏原因最多 100 字' };
    }
    const r = s.reviews.find((x) => x.id === input.id);
    if (!r) return { ok: false, message: '找不到這則評價' };
    r.isHidden = input.hidden;
    r.hiddenReason = input.hidden ? reason : null;
    r.repliedAt = reply === null ? null : reply !== r.reply ? new Date().toISOString() : r.repliedAt;
    r.reply = reply;
    return { ok: true };
  },

  async listMemberCoupons(memberId) {
    const s = db();
    sweepExpired(s);
    return s.memberCoupons
      .filter((x) => x.memberId === memberId)
      .map((x) => withCoupon(s, x))
      .sort((a, b) => b.grantedAt.localeCompare(a.grantedAt));
  },

  async issueCoupon(input): Promise<IssueCouponResult> {
    const s = db();
    const staff = s.members.find((m) => m.id === input.staffId);
    // Mirrors issue_coupon: only admins may hand out coupons.
    if (!staff || staff.role !== 'admin') throw new Error('forbidden');
    const code = input.code.trim().toUpperCase();
    const terms = {
      title: input.title.trim(),
      kind: input.kind,
      value: input.value,
      maxDiscount: input.maxDiscount,
      minSubtotal: input.minSubtotal,
      category: input.category?.trim() || null,
      endsAt: input.endsAt,
    };
    let coupon = s.coupons.find((c) => c.code === code);
    if (!coupon) {
      coupon = { id: randomUUID(), code, ...terms, startsAt: new Date().toISOString(), isActive: true };
      s.coupons.push(coupon);
    } else if (couponTermsDiffer(coupon, terms)) return { ok: false, message: couponCodeTaken(coupon) };
    let issued = 0;
    for (const m of s.members.filter((x) => x.role === 'customer' && (!input.phone || x.phone === input.phone))) {
      if (s.memberCoupons.some((x) => x.memberId === m.id && x.couponId === coupon.id)) continue;
      s.memberCoupons.push({ id: randomUUID(), memberId: m.id, couponId: coupon.id, status: 'available', orderId: null, grantedAt: new Date().toISOString(), usedAt: null });
      issued += 1;
    }
    return { ok: true, couponId: coupon.id, issued };
  },

  async listCoupons() {
    const s = db();
    return s.coupons.map((coupon) => {
      const held = s.memberCoupons.filter((x) => x.couponId === coupon.id);
      return { coupon: clone(coupon), issued: held.length, used: held.filter((x) => x.status === 'used').length };
    });
  },

  async listPreorderCampaigns(opts) {
    const s = db();
    return s.preorders.filter((c) => opts?.all || c.isActive).map((c) => toCampaign(s, c));
  },

  async getPreorderCampaign(id) {
    const s = db();
    const c = s.preorders.find((x) => x.id === id && x.isActive);
    return c ? toCampaign(s, c) : null;
  },

  async placePreorder(input) {
    const s = db();
    sweepExpired(s);
    const member = s.members.find((m) => m.id === input.memberId);
    if (!member) return { ok: false, code: 'PRODUCT_UNAVAILABLE', message: '請先登入' };
    const c = s.preorders.find((x) => x.id === input.campaignId);
    const now = new Date();
    const state = c ? campaignState(c, now) : 'upcoming';
    if (!c || state !== 'open') return { ok: false, code: 'PREORDER_CLOSED', message: state === 'closed' ? '這個預購檔期已截止' : '這個預購檔期還沒開放' };
    if (!validPickupDate(c, input.pickupOn, now)) {
      return { ok: false, code: 'PICKUP_DATE_INVALID', message: `取貨日要在 ${c.pickupFrom.slice(5).replace('-', '/')} 到 ${c.pickupTo.slice(5).replace('-', '/')} 之間` };
    }
    const invoice = checkInvoice(input.invoice ?? { type: 'member' });
    if (!invoice.ok) return { ok: false, code: 'INVALID_INVOICE', message: invoice.message };
    const lines: { product: Product; item: Store['preorders'][number]['items'][number]; qty: number; price: number }[] = [];
    for (const line of input.lines.filter((l) => l.qty > 0)) {
      const product = s.products.find((p) => p.slug === line.slug);
      const item = product ? c.items.find((i) => i.productId === product.id) : undefined;
      if (!product || !item || !product.isActive || product.status !== 'ready') {
        return { ok: false, code: 'PRODUCT_UNAVAILABLE', message: '這項商品不在這個預購檔期', slug: line.slug };
      }
      const left = preorderLeft(item) - lines.filter((l) => l.item === item).reduce((n, l) => n + l.qty, 0);
      if (line.qty > left) {
        return { ok: false, code: 'PREORDER_FULL', message: `${product.name}${left <= 0 ? '預購已額滿' : `預購只剩 ${left} 份`}`, slug: product.slug, remaining: left };
      }
      lines.push({ product, item, qty: line.qty, price: preorderPrice({ price: product.price, earlyPrice: item.earlyPrice }, c, now) });
    }
    if (lines.length === 0) return { ok: false, code: 'EMPTY_CART', message: '請至少選一項預購商品' };
    for (const l of lines) l.item.sold += l.qty;
    const subtotal = lines.reduce((n, l) => n + l.price * l.qty, 0);
    const order: Order = {
      id: randomUUID(),
      number: nextOrderNumber(s),
      memberId: member.id,
      status: 'pending_payment',
      paymentMethod: 'transfer',
      subtotal,
      pointsUsed: 0,
      promotionTitle: null,
      promotionDiscount: 0,
      gifts: [],
      addonDiscount: 0,
      discount: 0,
      total: subtotal,
      pickupLocationId: resolveStoreLocationId(s.locations),
      pickupToken: null,
      pickedUpAt: null,
      pickupDueAt: null,
      pickupSlot: null,
      invoice: invoice.invoice,
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + PAYMENT_HOLD_MINUTES * 60_000).toISOString(),
      termsVersion: input.termsVersion ?? null,
      termsAcceptedAt: input.termsVersion ? now.toISOString() : null,
      preorder: { campaignId: c.id, title: c.title, pickupOn: input.pickupOn },
      items: lines.map((l) => ({ productId: l.product.id, name: l.product.name, qty: l.qty, unitPrice: l.price, components: null, addonQty: 0 })),
    };
    s.orders.unshift(order);
    return { ok: true, order: clone(order) };
  },

  async savePreorderCampaign(input) {
    const s = db();
    const staff = s.members.find((m) => m.id === input.staffId);
    // Mirrors save_preorder_campaign: admins only.
    if (!staff || staff.role !== 'admin') throw new Error('forbidden');
    if (input.items.length === 0) return { ok: false as const, message: '請至少加入一項預購商品' };
    const bad = '檔期資料不正確：截止要晚於開放、早鳥在檔期內、取貨日在截止日之後、份數為正整數，同一商品只能列一次';
    const closesDay = new Date(new Date(input.closesAt).getTime() + 8 * 3_600_000).toISOString().slice(0, 10);
    if (
      !input.title.trim() || input.title.trim().length > 60 ||
      new Date(input.closesAt) <= new Date(input.opensAt) ||
      (input.earlyUntil && (new Date(input.earlyUntil) <= new Date(input.opensAt) || new Date(input.earlyUntil) > new Date(input.closesAt))) ||
      input.pickupTo < input.pickupFrom || input.pickupFrom < closesDay ||
      new Set(input.items.map((i) => i.slug)).size !== input.items.length ||
      input.items.some((i) => !Number.isInteger(i.quota) || i.quota < 1 || i.quota > 9999 || (i.earlyPrice !== null && (!Number.isInteger(i.earlyPrice) || i.earlyPrice <= 0)))
    ) {
      return { ok: false as const, message: bad };
    }
    const items = [];
    for (const i of input.items) {
      const p = s.products.find((x) => x.slug === i.slug && x.isActive && x.status === 'ready');
      if (!p) return { ok: false as const, message: '請選擇上架中的商品' };
      const priceError = earlyPriceError(p, i.earlyPrice);
      if (priceError) return { ok: false as const, message: priceError };
      items.push({ productId: p.id, earlyPrice: i.earlyPrice, quota: i.quota, sold: 0 });
    }
    const id = randomUUID();
    s.preorders.push({ id, title: input.title.trim(), opensAt: input.opensAt, closesAt: input.closesAt, earlyUntil: input.earlyUntil, pickupFrom: input.pickupFrom, pickupTo: input.pickupTo, isActive: true, items });
    return { ok: true as const, id };
  },

  async setPreorderActive(id, active, staffId) {
    const s = db();
    const staff = s.members.find((m) => m.id === staffId);
    if (!staff || staff.role !== 'admin') throw new Error('forbidden');
    const c = s.preorders.find((x) => x.id === id);
    if (!c) return { ok: false as const, message: '找不到這個檔期' };
    c.isActive = active;
    return { ok: true as const };
  },

  async listAddonOffers(opts) {
    const s = db();
    return s.addons
      .filter((a) => opts?.all || a.isActive)
      .flatMap((a) => {
        const p = s.products.find((x) => x.id === a.productId);
        if (!p || (!opts?.all && (!p.isActive || p.status !== 'ready'))) return [];
        return [{ productId: p.id, slug: p.slug, name: p.name, price: p.price, addonPrice: a.addonPrice, maxQty: a.maxQty, isActive: a.isActive }];
      });
  },

  async saveAddonOffer(input) {
    const s = db();
    const staff = s.members.find((m) => m.id === input.staffId);
    // Mirrors save_addon_offer: admins only.
    if (!staff || staff.role !== 'admin') throw new Error('forbidden');
    const p = s.products.find((x) => x.slug === input.slug);
    if (!p) return { ok: false as const, message: '找不到這個商品' };
    if (bundleParts(s, p.id).length) return { ok: false as const, message: '組合套餐不能設為加購品' };
    if (!Number.isInteger(input.addonPrice) || input.addonPrice <= 0 || input.addonPrice >= p.price) {
      return { ok: false as const, message: `加購價要大於 0，且低於原價 NT$${p.price}` };
    }
    if (!Number.isInteger(input.maxQty) || input.maxQty < 1 || input.maxQty > 10) return { ok: false as const, message: '每單上限要是 1 到 10' };
    const row = { productId: p.id, addonPrice: input.addonPrice, maxQty: input.maxQty, isActive: input.isActive };
    const i = s.addons.findIndex((a) => a.productId === p.id);
    if (i >= 0) s.addons[i] = row;
    else s.addons.push(row);
    return { ok: true as const };
  },

  async listPromotions(opts) {
    const s = db();
    const now = new Date();
    return s.promotions
      .filter((p) => opts?.all || (p.isActive && now >= new Date(p.startsAt) && now < new Date(p.endsAt)))
      .map((p) => clone(p));
  },

  async savePromotion(input) {
    const s = db();
    const staff = s.members.find((m) => m.id === input.staffId);
    // Mirrors save_promotion: admins only.
    if (!staff || staff.role !== 'admin') throw new Error('forbidden');
    let gift: Product | undefined;
    if (input.kind === 'spend_gift') {
      gift = s.products.find((p) => p.slug === input.giftSlug && p.isActive && p.status === 'ready');
      if (!gift) return { ok: false as const, message: '請選擇上架中的贈品' };
    }
    const ints = [input.threshold, input.value, input.giftQty].every((n) => Number.isInteger(n));
    if (!ints || input.threshold <= 0 || (input.kind !== 'spend_gift' && input.value <= 0) || input.giftQty < 1 || input.giftQty > 10
      || new Date(input.endsAt) <= new Date(input.startsAt) || !input.title.trim() || input.title.trim().length > 60) {
      return { ok: false as const, message: '活動資料不完整：門檻與折扣要是正整數，結束時間要晚於開始時間' };
    }
    const id = randomUUID();
    s.promotions.push({
      id,
      title: input.title.trim(),
      kind: input.kind,
      threshold: input.threshold,
      value: input.kind === 'spend_gift' ? 0 : input.value,
      giftProductId: gift?.id ?? null,
      giftName: gift?.name ?? null,
      giftQty: input.giftQty,
      category: input.category?.trim() || null,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      isActive: true,
    });
    return { ok: true as const, id };
  },

  async setPromotionActive(id, active, staffId) {
    const s = db();
    const staff = s.members.find((m) => m.id === staffId);
    if (!staff || staff.role !== 'admin') throw new Error('forbidden');
    const p = s.promotions.find((x) => x.id === id);
    if (!p) return { ok: false as const, message: '找不到這個活動' };
    p.isActive = active;
    return { ok: true as const };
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
    const s = db();
    return clone(s.notifications.filter((n) => n.memberId === memberId)).map((n) =>
      n.kind === 'back_in_stock' && !s.products.some((p) => p.slug === n.productSlug && p.isActive) ? { ...n, productSlug: null } : n,
    );
  },

  async remindExpiringPoints(now = new Date()) {
    const s = db();
    let sent = 0;
    for (const m of s.members) {
      for (const c of creditsToRemind(openCredits(s, m.id), now)) {
        if (s.notifications.some((n) => n.kind === 'points_expiring' && n.pointEntryId === c.id)) continue;
        notify(s, { id: randomUUID(), memberId: m.id, kind: 'points_expiring', orderId: null, pointEntryId: c.id, createdAt: now.toISOString() });
        sent += 1;
      }
    }
    return sent;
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

  async redeemPickup(token, locationId, staffId): Promise<RedeemResult> {
    const s = db();
    const resolved = resolvePickupOrder(s, token, locationId);
    if (!resolved.order) return resolved.result;
    if (resolved.order.preorder) holdPreorderStock(s, resolved.order);
    consumeOrderReservations(s, resolved.order.id);
    resolved.order.status = 'picked_up';
    resolved.order.pickedUpAt = new Date().toISOString();
    if (resolved.order.memberId) refreshTier(s, resolved.order.memberId, `訂單 ${resolved.order.number} 取貨`, new Date());
    if (resolved.order.memberId) rewardReferral(s, resolved.order, new Date());
    audit(s, { actorId: staffId, action: 'pickup_redeemed', targetType: 'order', targetId: resolved.order.id, targetLabel: resolved.order.number, amount: resolved.order.total, before: null, after: null });
    return { status: 'ok', order: clone(resolved.order) };
  },

  async findOrderForReturn(orderNumber): Promise<ReturnableOrder | null> {
    const s = db();
    const order = s.orders.find((o) => o.number === orderNumber.trim());
    if (!order) return null;
    const returns = s.returns.filter((r) => r.orderId === order.id);
    const lines = order.items.map((i) => {
      const product = s.products.find((p) => p.id === i.productId);
      return {
        productId: i.productId,
        slug: product?.slug ?? '',
        name: i.name,
        storageType: product?.storageType ?? 'frozen',
        bought: i.qty,
        returned: returnedQty(s, order.id, i.productId),
      };
    });
    return {
      order: clone(order),
      customerName: s.members.find((m) => m.id === order.memberId)?.displayName || '會員',
      lines,
      returns: clone(
        returns.map((r): ReturnRecord => ({
          id: r.id,
          orderId: r.orderId,
          reason: r.reason,
          handledBy: r.handledBy,
          pointsRefunded: r.pointsRefunded,
          pointsClawedBack: r.pointsClawedBack,
          createdAt: r.createdAt,
          items: r.items,
        })),
      ),
    };
  },

  async processPickupDeadlines(now = new Date()): Promise<PickupDeadlineRun> {
    const s = db();
    const notifyOrder = (o: Order, kind: Notification['kind']) => {
      if (!o.memberId || s.notifications.some((n) => n.orderId === o.id && n.kind === kind)) return false;
      notify(s, { id: randomUUID(), memberId: o.memberId, kind, orderId: o.id, createdAt: now.toISOString() });
      return true;
    };
    let reminded = 0;
    let overdue = 0;
    let refunds = 0;
    for (const o of s.orders) {
      if (o.status !== 'ready_for_pickup' || !o.pickupDueAt) continue;
      if (reminderDue(o.pickupDueAt, now) && notifyOrder(o, 'pickup_reminder')) reminded += 1;
    }
    for (const o of s.orders) {
      if (o.status !== 'ready_for_pickup' || !o.pickupDueAt || !isOverdue(o.pickupDueAt, now)) continue;
      if (o.preorder) holdPreorderStock(s, o);
      // Mirrors process_pickup_deadlines: frozen items go to the disposal pool, the rest is released.
      for (const r of s.reservations.filter((x) => x.orderId === o.id)) {
        const lot = s.lots.find((l) => l.id === r.lotId);
        const product = lot ? s.products.find((p) => p.id === lot.productId) : undefined;
        if (!lot || !product || product.storageType !== 'frozen') continue;
        lot.qty -= r.qty;
        s.disposals.push({
          source: 'overdue',
          orderId: o.id,
          returnId: null,
          productId: product.id,
          lotId: lot.id,
          qty: r.qty,
          reason: '逾期未取',
          actorId: null,
          createdAt: now.toISOString(),
        });
      }
      s.reservations = s.reservations.filter((x) => x.orderId !== o.id);
      o.status = 'overdue';
      if (refundOverdue(s, o, now)) refunds += 1;
      notifyOrder(o, 'pickup_overdue');
      overdue += 1;
    }
    return { reminded, overdue, refunds };
  },

  async registerReturn(input): Promise<RegisterReturnResult> {
    const s = db();
    const staff = s.members.find((m) => m.id === input.staffId);
    // Mirrors register_return: only store staff and admins may register a return.
    if (!staff || staff.role === 'customer') throw new Error('forbidden');
    const order = s.orders.find((o) => o.id === input.orderId);
    if (!order) return { ok: false, code: 'NOT_FOUND', message: '找不到這筆訂單' };
    const existing = s.returns.find((r) => r.requestKey === input.requestKey);
    if (existing) return { ok: true, alreadyProcessed: true, returnId: existing.id };
    if (input.requestKey.length < 8 || input.requestKey.length > 64) return { ok: false, code: 'INVALID', message: '請重新整理頁面後再送出' };
    const reason = input.reason.trim();
    if (!reason) return { ok: false, code: 'REASON_REQUIRED', message: '請填寫退貨原因' };
    if (order.status !== 'picked_up') return { ok: false, code: 'NOT_RETURNABLE', message: '只有已取貨、且還有商品未退的訂單可以退貨' };

    const lines = input.lines.filter((l) => l.qty > 0);
    const seen = new Set<string>();
    const planned: { product: Product; qty: number; unitPrice: number; condition: ReturnRecord['items'][number]['condition']; disposition: ReturnRecord['items'][number]['disposition'] }[] = [];
    for (const line of lines) {
      const product = s.products.find((p) => p.slug === line.slug);
      const item = product ? order.items.find((i) => i.productId === product.id) : undefined;
      if (!product || !item || seen.has(line.slug)) return { ok: false, code: 'NOT_IN_ORDER', message: '退貨商品不在這筆訂單裡', slug: line.slug };
      seen.add(line.slug);
      const left = item.qty - returnedQty(s, order.id, product.id);
      if (line.qty > left) return { ok: false, code: 'QTY_EXCEEDED', message: `${product.name}最多還能退 ${left} 份`, slug: product.slug };
      const condition = product.storageType === 'frozen' ? 'frozen' : line.condition;
      if (!dispositionAllowed(product.storageType, condition, line.disposition)) {
        const message =
          product.storageType === 'frozen'
            ? `${product.name}是冷凍品，只能轉入食安檢驗／報廢池，不能回補庫存`
            : product.storageType === 'ambient'
              ? `${product.name}要確認未拆封才能回補庫存`
              : `${product.name}要確認完好才能回補庫存`;
        return { ok: false, code: 'DISPOSITION_NOT_ALLOWED', message, slug: product.slug };
      }
      planned.push({ product, qty: line.qty, unitPrice: item.unitPrice, condition, disposition: line.disposition });
    }
    if (planned.length === 0) return { ok: false, code: 'EMPTY', message: '請至少選擇一項退貨商品' };

    const now = new Date();
    const prior = s.returns.filter((r) => r.orderId === order.id);
    const priceOf = (productId: string) => order.items.find((i) => i.productId === productId)?.unitPrice ?? 0;
    const share = returnPointShare({
      pointsUsed: order.pointsUsed,
      pointsEarned: orderPointsEarned(s, order.id),
      subtotal: order.subtotal,
      returnedValueBefore: prior.flatMap((r) => r.items).reduce((sum, i) => sum + i.qty * priceOf(i.productId), 0),
      returnedValueNow: planned.reduce((sum, p) => sum + p.qty * p.unitPrice, 0),
      refundedBefore: prior.reduce((sum, r) => sum + r.pointsRefunded, 0),
      clawedBackBefore: prior.reduce((sum, r) => sum + r.pointsClawedBack, 0),
    });
    let refund = 0;
    let clawBack = 0;
    if (order.memberId) {
      refund = share.refund;
      refundOrderPoints(s, order, refund, `訂單 ${order.number} 退貨，退回折抵點數`, now);
      expireMember(s, order.memberId, now);
      const balance = s.members.find((m) => m.id === order.memberId)?.points ?? 0;
      clawBack = Math.min(share.clawBack, balance);
      addPoints(s, order.memberId, -clawBack, `訂單 ${order.number} 退貨，扣回累積點數`, order.id, { kind: 'clawback', now });
    }

    const id = randomUUID();
    for (const p of planned) {
      let left = p.qty;
      const lots = s.allocations
        .filter((a) => a.orderId === order.id && a.productId === p.product.id)
        .map((a) => ({ a, lot: s.lots.find((l) => l.id === a.lotId)! }))
        .sort((x, y) => y.lot.expiresOn.localeCompare(x.lot.expiresOn));
      for (const { a, lot } of lots) {
        if (left === 0) break;
        const open = a.qty - returnedFromLot(s, order.id, lot.id);
        if (open <= 0) continue;
        const take = Math.min(left, open);
        applyReturnItem(s, { returnId: id, order, product: p.product, lotId: lot.id, qty: take, disposition: p.disposition, reason, actorId: staff.id, now });
        left -= take;
      }
      if (left > 0) {
        const lotId =
          p.disposition === 'restock'
            ? lotsAt(s, p.product.id, order.pickupLocationId ?? '').sort((x, y) => y.expiresOn.localeCompare(x.expiresOn))[0]?.id ?? null
            : null;
        applyReturnItem(s, { returnId: id, order, product: p.product, lotId, qty: left, disposition: p.disposition, reason, actorId: staff.id, now });
      }
    }
    s.returns.push({
      id,
      orderId: order.id,
      requestKey: input.requestKey,
      handledById: staff.id,
      reason,
      handledBy: staff.displayName || '門市人員',
      pointsRefunded: refund,
      pointsClawedBack: clawBack,
      createdAt: now.toISOString(),
      items: planned.map((p) => ({ productId: p.product.id, name: p.product.name, qty: p.qty, condition: p.condition, disposition: p.disposition })),
    });
    recordReturnRefund(s, order, id, now);
    if (order.items.every((i) => returnedQty(s, order.id, i.productId) >= i.qty)) order.status = 'returned';
    // 21.1 AC-2: the refunded money leaves the tier spend, which may lower the tier.
    if (order.memberId) refreshTier(s, order.memberId, `訂單 ${order.number} 退貨`, now);
    voidReferral(s, order, now);
    return { ok: true, alreadyProcessed: false, returnId: id };
  },

  async listRefunds(filter) {
    return clone(
      db()
        .refunds.filter((r) => (!filter?.orderId || r.orderId === filter.orderId) && (!filter?.openOnly || r.refundedAt === null))
        .sort((a, b) => a.dueAt.localeCompare(b.dueAt)),
    );
  },

  async markRefundPaid(refundId, staffId): Promise<MarkRefundResult> {
    const s = db();
    const staff = s.members.find((m) => m.id === staffId);
    // Mirrors mark_refund_paid: only store staff and admins.
    if (!staff || staff.role === 'customer') throw new Error('forbidden');
    const refund = s.refunds.find((r) => r.id === refundId);
    if (!refund) return { ok: false, reason: 'NOT_FOUND' };
    if (refund.refundedAt) return { ok: true, alreadyPaid: true };
    refund.refundedAt = new Date().toISOString();
    refund.refundedBy = staff.displayName || '門市人員';
    const order = s.orders.find((o) => o.id === refund.orderId);
    audit(s, { actorId: staff.id, action: 'refund_paid', targetType: 'refund', targetId: refund.id, targetLabel: order?.number ?? '', amount: refund.amount, before: null, after: null });
    return { ok: true, alreadyPaid: false };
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
    audit(s, { actorId, action: 'stock_adjusted', targetType: 'lot', targetId: lot.id, targetLabel: lot.lotNo, amount: null, before: String(lot.qty - delta), after: `${lot.qty}（${reason}）` });
    if (delta > 0) notifyRestocked(s);
    return { ok: true };
  },

  async updateProduct(slug, u: LabelUpdate, actorId) {
    const s = db();
    const p = s.products.find((x) => x.slug === slug);
    if (!p) throw new Error('Product not found');
    if (actorId && u.price !== p.price) {
      audit(s, { actorId, action: 'price_changed', targetType: 'product', targetId: p.id, targetLabel: p.slug, amount: u.price, before: String(p.price), after: String(u.price) });
    }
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

  async logChatTurn(turn) {
    db().chatTurns.push({ ...turn, id: randomUUID(), followedUpAt: null, createdAt: new Date().toISOString() });
  },

  async listChatTurns(opts = {}) {
    const rows = db()
      .chatTurns.filter((t) => !opts.followupOnly || (t.needsFollowup && !t.followedUpAt))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return structuredClone(rows.slice(0, opts.limit ?? 200));
  },

  async markChatFollowedUp(turnId) {
    const turn = db().chatTurns.find((t) => t.id === turnId);
    if (!turn || turn.followedUpAt) return false;
    turn.followedUpAt = new Date().toISOString();
    return true;
  },

  async getAnalyticsSource(sinceIso): Promise<AnalyticsSource> {
    const s = db();
    sweepExpired(s);
    // Live demo rows plus generated sample history (labelled 示範資料 on the page).
    const demo = demoHistory(s.products);
    const since = (x: { createdAt: string }) => x.createdAt >= sinceIso;
    return {
      sample: true,
      orders: clone([...demo.orders, ...s.orders].filter(since)),
      products: clone(s.products),
      lots: clone(s.lots),
      pointEntries: clone([...demo.pointEntries, ...s.points].filter(since)),
      returns: [
        ...demo.returns,
        ...s.returns.map((r) => ({ id: r.id, orderId: r.orderId, createdAt: r.createdAt, items: r.items.map((i) => ({ productId: i.productId, qty: i.qty })) })),
      ].filter(since),
      refunds: clone(s.refunds.filter((r) => r.refundedAt === null)),
      openChatFollowups: s.chatTurns.filter((t) => t.needsFollowup && !t.followedUpAt).length,
      stockAlerts: stockAlerts(s, new Date()),
    };
  },

  async tableStats(): Promise<TableStat[]> {
    const s = db();
    const latest = (rows: { createdAt: string }[]) => rows.reduce<string | null>((m, r) => (!m || r.createdAt > m ? r.createdAt : m), null);
    const data: Record<string, { createdAt: string }[] | number> = {
      orders: s.orders,
      payments: s.orders.filter((o) => o.status !== 'pending_payment' && o.status !== 'cancelled').length,
      inventory_lots: s.lots.length,
      order_returns: s.returns,
      order_refunds: s.refunds,
      point_ledger: s.points,
      notifications: s.notifications,
      stock_adjustments: s.adjustments,
      products: s.products.length,
      members: s.members.length,
      chat_turns: s.chatTurns,
    };
    return STATUS_TABLES.map(({ table, label, layer }) => {
      const d = data[table];
      return typeof d === 'number'
        ? { table, label, layer, rows: d, latestAt: null, ok: true }
        : { table, label, layer, rows: d?.length ?? 0, latestAt: d ? latest(d) : null, ok: true };
    });
  },
};
