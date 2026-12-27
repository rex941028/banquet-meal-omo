import 'server-only';
import { randomUUID } from 'node:crypto';
import { nextTier, tierRule, type MemberTier } from '@/lib/members/tiers';
import type { ReferralError } from '@/lib/members/referral';
import { STAFF_ERRORS } from '@/lib/staff/rules';
import { normalizeTwPhone, toE164 } from '@/lib/utils';
import { BIRTHDAY_CHANGES_ALLOWED, taipeiYearMonth } from '@/lib/members/birthday';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AuditAction,
  AuditEntry,
  StaffMember,
  ProductReview,
  LotRecall,
  RedemptionTicket,
  ChatTurn,
  Coupon,
  Promotion,
  AddonOffer,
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
  OrderStatus,
  PickupSlot,
  PointEntry,
  Product,
  Refund,
  ReturnRecord,
  ProductWithStock,
  StockAdjustment,
} from '@/types/domain';
import type {
  SubmitReviewResult,
  TicketLookup,
  IssueTicketResult,
  PlacePreorderResult,
  CancelOrderResult,
  CommitResult,
  CreateOrderResult,
  MarkRefundResult,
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
} from '@/types/contracts';
import { createServerSupabase, createServiceSupabase } from '@/lib/data/supabase/server';
import type { AdminOrderRow, Repo, StockAlertLogEntry } from '../repo';
import { DEFAULT_SAFETY_STOCK, type StockAlert } from '@/lib/inventory/alerts';
import { resolveStoreLocationId } from '@/lib/locations/resolve';
import type { AnalyticsReturn, AnalyticsSource, TableStat } from '@/types/analytics';
import { STATUS_TABLES } from '@/lib/analytics/tables';
import { isLabelComplete } from '@/lib/products/label';
import type { InvoiceType } from '@/lib/orders/invoice';
import { checkTraceDocument, normalizeLot, traceDocPath, type TraceDocType } from '@/lib/trace/rules';

const TRACE_BUCKET = 'trace-docs';

type Row = Record<string, unknown>;

const ORDER_SELECT = '*, order_items(product_id, name, qty, unit_price, components, addon_qty), order_gifts(product_id, name, qty), pickup_slots(id, starts_at, ends_at), preorder_campaigns(title)';

function toTicket(r: Row): RedemptionTicket {
  return {
    id: r.id as string,
    memberId: r.member_id as string,
    code: r.code as string,
    title: r.title as string,
    description: r.description as string,
    startsAt: r.starts_at as string,
    endsAt: r.ends_at as string,
    status: r.status as RedemptionTicket['status'],
    usedAt: (r.used_at as string | null) ?? null,
    createdAt: r.created_at as string,
  };
}

function toReview(r: Row): ProductReview {
  const p = (r.products as Row | null) ?? null;
  return {
    id: r.id as string,
    orderId: r.order_id as string,
    productId: r.product_id as string,
    productSlug: (p?.slug as string | undefined) ?? '',
    productName: (p?.name as string | undefined) ?? '',
    memberId: r.member_id as string,
    authorLabel: r.author_label as string,
    rating: r.rating as number,
    body: r.body as string,
    isHidden: r.is_hidden as boolean,
    hiddenReason: (r.hidden_reason as string | null) ?? null,
    reply: (r.reply as string | null) ?? null,
    repliedAt: (r.replied_at as string | null) ?? null,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
  };
}

function toCoupon(r: Row): Coupon {
  return {
    id: r.id as string,
    code: r.code as string,
    title: r.title as string,
    kind: r.kind as Coupon['kind'],
    value: r.value as number,
    maxDiscount: (r.max_discount as number | null) ?? null,
    minSubtotal: r.min_subtotal as number,
    category: (r.category as string | null) ?? null,
    startsAt: r.starts_at as string,
    endsAt: r.ends_at as string,
    isActive: r.is_active as boolean,
  };
}

function toCampaign(r: Row): PreorderCampaign {
  return {
    id: r.id as string,
    title: r.title as string,
    opensAt: r.opens_at as string,
    closesAt: r.closes_at as string,
    earlyUntil: (r.early_until as string | null) ?? null,
    pickupFrom: r.pickup_from as string,
    pickupTo: r.pickup_to as string,
    isActive: r.is_active as boolean,
    items: ((r.preorder_items as Row[] | undefined) ?? []).map((i) => {
      const p = (i.products as Row | null) ?? {};
      return {
        productId: i.product_id as string,
        slug: p.slug as string,
        name: p.name as string,
        price: p.price as number,
        earlyPrice: (i.early_price as number | null) ?? null,
        quota: i.quota as number,
        sold: i.sold as number,
      };
    }),
  };
}

const CAMPAIGN_SELECT = '*, preorder_items(product_id, early_price, quota, sold, products(slug, name, price))';

function toPromotion(r: Row): Promotion {
  const gift = (r.products as Row | null | undefined) ?? null;
  return {
    id: r.id as string,
    title: r.title as string,
    kind: r.kind as Promotion['kind'],
    threshold: r.threshold as number,
    value: r.value as number,
    giftProductId: (r.gift_product_id as string | null) ?? null,
    giftName: (gift?.name as string | undefined) ?? null,
    giftQty: r.gift_qty as number,
    category: (r.category as string | null) ?? null,
    startsAt: r.starts_at as string,
    endsAt: r.ends_at as string,
    isActive: r.is_active as boolean,
  };
}

function toTrace(r: Row): TraceRecord {
  const product = (r.products as Row | null) ?? {};
  return {
    id: r.id as string,
    productId: r.product_id as string,
    productSlug: (product.slug as string | undefined) ?? '',
    productName: (product.name as string | undefined) ?? '',
    lotNo: r.lot_no as string,
    origin: r.origin as string,
    supplier: r.supplier as string,
    receivedOn: r.received_on as string,
    allergens: (r.allergens as string[] | null) ?? [],
    documentName: r.document_name as string,
    documentType: r.document_type as string,
    published: r.published as boolean,
    updatedAt: r.updated_at as string,
  };
}

function toSlot(r: Row): PickupSlot {
  return {
    id: r.id as string,
    locationId: r.location_id as string,
    startsAt: r.starts_at as string,
    endsAt: r.ends_at as string,
    capacity: r.capacity as number,
    booked: r.booked as number,
  };
}

function toProduct(r: Row): Product {
  return {
    id: r.id as string,
    slug: r.slug as string,
    name: r.name as string,
    category: r.category as string,
    description: r.description as string,
    price: r.price as number,
    servings: r.servings as string,
    netWeightG: (r.net_weight_g as number | null) ?? null,
    ingredients: (r.ingredients as string[]) ?? [],
    allergens: (r.allergens as string[]) ?? [],
    storage: r.storage as string,
    shelfLifeDays: (r.shelf_life_days as number | null) ?? null,
    heating: (r.heating as string[]) ?? [],
    nutrition: (r.nutrition as string | null) ?? '',
    dietType: ((r.diet_type as string | null) ?? '') as Product['dietType'],
    ingredientOrigin: (r.ingredient_origin as string | null) ?? '',
    madeIn: (r.made_in as string | null) ?? '',
    additives: (r.additives as string[] | null) ?? [],
    makerName: (r.maker_name as string | null) ?? '',
    makerPhone: (r.maker_phone as string | null) ?? '',
    makerAddress: (r.maker_address as string | null) ?? '',
    liabilityInsuranceNo: (r.liability_insurance_no as string | null) ?? '',
    foodBusinessRegNo: (r.food_business_reg_no as string | null) ?? '',
    storageType: (r.storage_type as Product['storageType']) ?? 'frozen',
    tone: r.tone as string,
    imageUrl: (r.image_url as string | null) ?? null,
    status: r.status as Product['status'],
    isActive: r.is_active as boolean,
  };
}

function toChatTurn(r: Row): ChatTurn {
  return {
    id: r.id as string,
    sessionId: r.session_id as string,
    memberId: (r.member_id as string | null) ?? null,
    question: r.question as string,
    answer: r.answer as string,
    intent: r.intent as string,
    tier: r.tier as ChatTurn['tier'],
    needsFollowup: r.needs_followup as boolean,
    latencyMs: (r.latency_ms as number | null) ?? null,
    followedUpAt: (r.followed_up_at as string | null) ?? null,
    createdAt: r.created_at as string,
  };
}

function toOrder(r: Row): Order {
  const items = (r.order_items as Row[] | undefined) ?? [];
  const slot = (r.pickup_slots as Row | null | undefined) ?? null;
  return {
    id: r.id as string,
    number: r.number as string,
    memberId: (r.member_id as string | null) ?? null,
    status: r.status as OrderStatus,
    paymentMethod: (r.payment_method as Order['paymentMethod']) ?? null,
    subtotal: r.subtotal as number,
    pointsUsed: r.points_used as number,
    promotionTitle: (r.promotion_title as string | null) ?? null,
    promotionDiscount: (r.promotion_discount as number | null) ?? 0,
    addonDiscount: (r.addon_discount as number | null) ?? 0,
    preorder: r.preorder_campaign_id
      ? {
          campaignId: r.preorder_campaign_id as string,
          title: ((r.preorder_campaigns as Row | null)?.title as string | undefined) ?? '',
          pickupOn: r.preorder_pickup_on as string,
        }
      : null,
    gifts: ((r.order_gifts as Row[] | undefined) ?? []).map((g) => ({ productId: g.product_id as string, name: g.name as string, qty: g.qty as number })),
    discount: (r.discount as number | null) ?? 0,
    total: r.total as number,
    pickupLocationId: (r.pickup_location_id as string | null) ?? null,
    pickupToken: (r.pickup_token as string | null) ?? null,
    pickedUpAt: (r.picked_up_at as string | null) ?? null,
    pickupDueAt: (r.pickup_due_at as string | null) ?? null,
    pickupSlot: slot ? { id: slot.id as string, startsAt: slot.starts_at as string, endsAt: slot.ends_at as string } : null,
    invoice: {
      type: ((r.invoice_type as InvoiceType | null) ?? 'member'),
      carrier: (r.invoice_carrier as string | null) ?? null,
      taxId: (r.invoice_tax_id as string | null) ?? null,
      donationCode: (r.invoice_donation_code as string | null) ?? null,
    },
    createdAt: r.created_at as string,
    expiresAt: (r.expires_at as string | null) ?? null,
    termsVersion: (r.terms_version as string | null) ?? null,
    termsAcceptedAt: (r.terms_accepted_at as string | null) ?? null,
    items: items.map((i) => ({
      productId: i.product_id as string,
      name: i.name as string,
      qty: i.qty as number,
      unitPrice: i.unit_price as number,
      components: (i.components as { name: string; qty: number }[] | null) ?? null,
      addonQty: (i.addon_qty as number | null) ?? 0,
    })),
  };
}

function toPointEntry(r: Row): PointEntry {
  return {
    id: r.id as string,
    memberId: r.member_id as string,
    orderId: (r.order_id as string | null) ?? null,
    delta: r.delta as number,
    reason: r.reason as string,
    kind: r.kind as PointEntry['kind'],
    createdAt: r.created_at as string,
    expiresAt: (r.expires_at as string | null) ?? null,
    remaining: (r.remaining as number | null) ?? null,
    sourceExpiresAt: (r.source_expires_at as string | null) ?? null,
    multiplierPct: (r.multiplier_pct as number | null) ?? null,
  };
}

function toMember(r: Row): Member {
  return {
    id: r.id as string,
    phone: (r.phone as string | null) ?? '',
    displayName: r.display_name as string,
    role: r.role as Member['role'],
    points: r.points as number,
    lineUserId: (r.line_user_id as string | null) ?? null,
    disabledAt: (r.disabled_at as string | null) ?? null,
  };
}

/** One row of stock_alert_snapshot / _stock_alerts (30.3). */
function toStockAlert(r: Row): StockAlert {
  return {
    kind: r.kind as StockAlert['kind'],
    level: r.level as StockAlert['level'],
    productId: r.product_id as string,
    productName: r.product_name as string,
    lotId: (r.lot_id as string | null) ?? null,
    lotNo: (r.lot_no as string | null) ?? null,
    locationId: (r.location_id as string | null) ?? null,
    qty: r.qty as number,
    safetyStock: (r.safety_stock as number | null) ?? null,
    expiresOn: (r.expires_on as string | null) ?? null,
    daysLeft: (r.days_left as number | null) ?? null,
  };
}

function must<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

async function withStock(sb: SupabaseClient, products: Product[]): Promise<ProductWithStock[]> {
  const avail = must(await sb.rpc('product_availability')) as Row[];
  const parts = must(await sb.from('bundle_items').select('bundle_id, product_id, qty, products!bundle_items_product_id_fkey(slug, name)')) as Row[];
  const now = new Date().toISOString();
  const open = (must(await sb.from('preorder_campaigns').select(CAMPAIGN_SELECT).eq('is_active', true).lte('opens_at', now).gt('closes_at', now)) as Row[]).map(toCampaign);
  const storeId = resolveStoreLocationId();
  return products.map((p) => {
    const byLoc: Record<string, number> = {};
    for (const a of avail.filter((x) => x.product_id === p.id)) byLoc[a.location_id as string] = a.available as number;
    const mine = parts.filter((x) => x.bundle_id === p.id);
    const bundleItems = mine.length
      ? mine.map((x) => {
          const c = (x.products as Row | null) ?? {};
          return { productId: x.product_id as string, slug: c.slug as string, name: c.name as string, qty: x.qty as number };
        })
      : undefined;
    // Shoppers can only buy what sits in the pickup store.
    const c = open.find((x) => x.items.some((i) => i.productId === p.id));
    const item = c?.items.find((i) => i.productId === p.id);
    const preorder = c && item ? { campaignId: c.id, title: c.title, closesAt: c.closesAt, remaining: Math.max(item.quota - item.sold, 0) } : undefined;
    return { ...p, availableByLocation: byLoc, available: byLoc[storeId] ?? 0, ...(bundleItems ? { bundleItems } : {}), ...(preorder ? { preorder } : {}) };
  });
}

async function orderById(sb: SupabaseClient, id: string): Promise<Order | null> {
  const { data } = await sb.from('orders').select(ORDER_SELECT).eq('id', id).maybeSingle();
  return data ? toOrder(data as Row) : null;
}

function toRecall(r: Row): LotRecall {
  return {
    id: r.id as string,
    lotNo: r.lot_no as string,
    productName: r.product_name as string,
    reason: r.reason as string,
    recalledByName: r.recalled_by_name as string,
    ordersCount: r.orders_count as number,
    membersNotified: r.members_notified as number,
    reservationsMoved: r.reservations_moved as number,
    ordersShort: r.orders_short as number,
    createdAt: r.created_at as string,
  };
}

export const supabaseRepo: Repo = {
  mode: 'supabase',

  async listProducts(opts) {
    const sb = await createServerSupabase();
    let q = sb.from('products').select('*').order('created_at');
    if (!opts?.includeInactive) q = q.eq('is_active', true);
    const rows = must(await q) as Row[];
    return withStock(sb, rows.map(toProduct));
  },

  async getProduct(slug) {
    const sb = await createServerSupabase();
    const { data } = await sb.from('products').select('*').eq('slug', slug).maybeSingle();
    if (!data) return null;
    const [p] = await withStock(sb, [toProduct(data as Row)]);
    return p ?? null;
  },

  async placeOrder(input): Promise<CreateOrderResult> {
    const sb = await createServerSupabase();
    const res = must(
      await sb.rpc('place_order_once', {
        p_request_key: input.requestKey ?? randomUUID(),
        p_lines: input.lines,
        p_use_points: input.usePoints,
        p_options: {
          invoice: input.invoice ?? { type: 'member' },
          ...(input.slotId ? { slot_id: input.slotId } : {}),
          ...(input.memberCouponId ? { member_coupon_id: input.memberCouponId } : {}),
          ...(input.addons?.length ? { addons: input.addons } : {}),
        },
      }),
    ) as Row;
    if (!res.ok) {
      return {
        ok: false,
        code: res.code as Extract<CreateOrderResult, { ok: false }>['code'],
        message: res.message as string,
        slug: (res.slug as string | undefined) ?? undefined,
        remaining: (res.remaining as number | undefined) ?? undefined,
      };
    }
    if (input.termsVersion) {
      // US-11.1 AC-3: recorded once, by the order's own member, right after the order exists.
      must(await sb.rpc('record_terms_consent', { p_order: res.order_id, p_version: input.termsVersion }));
    }
    const order = await orderById(sb, res.order_id as string);
    if (!order) throw new Error('Order created but not readable');
    return { ok: true, order };
  },

  async getOrder(id) {
    return orderById(await createServerSupabase(), id);
  },

  async confirmPayment(c): Promise<CommitResult> {
    // Runs as the signed-in staff member; confirm_payment checks the role itself.
    const sb = await createServerSupabase();
    const res = must(await sb.rpc('confirm_payment', { p_order: c.orderId, p_amount: c.amount })) as Row;
    if (!res.ok) return { ok: false, reason: res.reason as 'NOT_FOUND' | 'AMOUNT_MISMATCH' | 'NOT_PENDING' };
    const order = await orderById(sb, res.order_id as string);
    if (!order) return { ok: false, reason: 'NOT_FOUND' };
    return { ok: true, order, alreadyProcessed: Boolean(res.already) };
  },

  async releaseExpired() {
    return must(await createServiceSupabase().rpc('release_expired')) as number;
  },

  async cancelOrder(orderId): Promise<CancelOrderResult> {
    // Runs as the signed-in member; cancel_order only finds the caller's own orders.
    const sb = await createServerSupabase();
    const res = must(await sb.rpc('cancel_order', { p_order: orderId })) as Row;
    if (!res.ok) return { ok: false, reason: res.reason as 'NOT_FOUND' | 'NOT_PENDING' };
    return { ok: true, alreadyCancelled: Boolean(res.already) };
  },

  async listPickupSlots(locationId) {
    const sb = await createServerSupabase();
    const now = new Date();
    const until = new Date(now.getTime() + 14 * 24 * 60 * 60_000);
    const rows = must(
      await sb
        .from('pickup_slots')
        .select('*')
        .eq('location_id', locationId)
        .gt('starts_at', now.toISOString())
        .lte('starts_at', until.toISOString())
        .order('starts_at'),
    ) as Row[];
    return rows.map(toSlot);
  },

  async reschedulePickup(orderId, _memberId, slotId): Promise<RescheduleResult> {
    // Runs as the signed-in member; reschedule_pickup only finds the caller's own orders.
    const sb = await createServerSupabase();
    const res = must(await sb.rpc('reschedule_pickup', { p_order: orderId, p_slot: slotId })) as Row;
    if (!res.ok) return { ok: false, reason: res.reason as Extract<RescheduleResult, { ok: false }>['reason'] };
    return { ok: true, alreadyThere: Boolean(res.already) };
  },

  async listStockAlerts(now = new Date()) {
    // Runs as the signed-in staff member; stock_alert_snapshot checks the role.
    const sb = await createServerSupabase();
    return (must(await sb.rpc('stock_alert_snapshot', { p_now: now.toISOString() })) as Row[]).map(toStockAlert);
  },

  async raiseStockAlerts(now = new Date()) {
    return must(await createServiceSupabase().rpc('raise_stock_alerts', { p_now: now.toISOString() })) as number;
  },

  async listStockAlertLog(limit = 50) {
    const sb = await createServerSupabase();
    const rows = must(
      await sb.from('stock_alerts').select('*, products(name), inventory_lots(lot_no)').order('created_at', { ascending: false }).limit(limit),
    ) as Row[];
    return rows.map(
      (r): StockAlertLogEntry => ({
        id: r.id as string,
        kind: r.kind as StockAlertLogEntry['kind'],
        level: r.level as StockAlertLogEntry['level'],
        productName: ((r.products as Row | null)?.name as string | undefined) ?? '',
        lotNo: ((r.inventory_lots as Row | null)?.lot_no as string | undefined) ?? null,
        qty: r.qty as number,
        expiresOn: (r.expires_on as string | null) ?? null,
        createdAt: r.created_at as string,
      }),
    );
  },

  async listSafetyStock() {
    const sb = await createServerSupabase();
    const products = must(await sb.from('products').select('id, slug, name').eq('is_active', true).order('name')) as Row[];
    const settings = must(await sb.from('product_stock_settings').select('product_id, safety_stock')) as Row[];
    return products.map((p) => ({
      slug: p.slug as string,
      name: p.name as string,
      safetyStock: (settings.find((x) => x.product_id === p.id)?.safety_stock as number | undefined) ?? DEFAULT_SAFETY_STOCK,
    }));
  },

  async setSafetyStock(slug, qty) {
    // Runs as the signed-in admin; set_safety_stock checks the role.
    const sb = await createServerSupabase();
    const res = must(await sb.rpc('set_safety_stock', { p_slug: slug, p_qty: qty })) as Row;
    return res.ok ? { ok: true as const } : { ok: false as const, message: res.message as string };
  },

  async listGiftBoxes() {
    const sb = await createServerSupabase();
    const settings = must(await sb.from('gift_box_settings').select('*, products(*)')) as Row[];
    const active = settings.filter((r) => (r.products as Row | null)?.is_active);
    const products = await withStock(sb, active.map((r) => toProduct(r.products as Row)));
    const supply = must(await sb.rpc('product_availability')) as Row[];
    return active.map(
      (r, i): GiftBox => ({
        product: products[i]!,
        minOrderQty: r.min_order_qty as number,
        leadDays: r.lead_days as number,
        supply: supply.filter((a) => a.product_id === r.product_id).reduce((sum, a) => sum + (a.available as number), 0),
      }),
    );
  },

  async getGiftBox(slug) {
    return (await this.listGiftBoxes()).find((g) => g.product.slug === slug) ?? null;
  },

  async submitGiftRequest(input): Promise<GiftRequestResult> {
    // Guests may send a request too; submit_gift_request checks everything again.
    const sb = await createServerSupabase();
    const res = must(
      await sb.rpc('submit_gift_request', {
        p: {
          request_key: input.requestKey,
          product_slug: input.productSlug,
          qty: input.qty,
          wanted_on: input.wantedOn,
          contact_name: input.contactName,
          contact_phone: input.contactPhone,
          note: input.note,
        },
      }),
    ) as Row;
    if (!res.ok) {
      return {
        ok: false,
        code: res.code as Extract<GiftRequestResult, { ok: false }>['code'],
        message: res.message as string,
        supply: (res.supply as number | undefined) ?? undefined,
      };
    }
    return { ok: true, already: Boolean(res.already), number: res.number as string, wantedOn: res.wanted_on as string, qty: res.qty as number, subtotal: res.subtotal as number };
  },

  async listGiftRequests() {
    const sb = await createServerSupabase();
    const rows = must(await sb.from('gift_requests').select('*, products(name)').order('created_at', { ascending: false })) as Row[];
    return rows.map(
      (r): GiftRequest => ({
        id: r.id as string,
        number: r.number as string,
        productName: ((r.products as Row | null)?.name as string | undefined) ?? '',
        qty: r.qty as number,
        unitPrice: r.unit_price as number,
        subtotal: r.subtotal as number,
        wantedOn: r.wanted_on as string,
        contactName: r.contact_name as string,
        contactPhone: r.contact_phone as string,
        note: r.note as string,
        status: r.status as GiftRequest['status'],
        createdAt: r.created_at as string,
      }),
    );
  },

  async setGiftRequestStatus(number, status) {
    // Runs as the signed-in staff member; set_gift_request_status checks the role itself.
    const sb = await createServerSupabase();
    const res = must(await sb.rpc('set_gift_request_status', { p_number: number, p_status: status })) as Row;
    return res.ok ? { ok: true } : { ok: false, reason: res.reason as 'NOT_FOUND' | 'NOT_PENDING' };
  },

  async saveTraceRecord(input): Promise<SaveTraceResult> {
    // Runs as the signed-in admin: storage policies and save_trace_record both check the role.
    const sb = await createServerSupabase();
    let uploaded: { path: string; name: string; type: string } | null = null;
    if (input.document) {
      const bad = checkTraceDocument({ name: input.document.name, type: input.document.type, size: input.document.bytes.byteLength });
      if (bad) return { ok: false, code: 'UPLOAD_FAILED', message: bad };
      const { data: product } = await sb.from('products').select('id').eq('slug', input.productSlug).maybeSingle();
      if (!product) return { ok: false, code: 'PRODUCT_NOT_FOUND', message: '找不到這個商品' };
      const path = traceDocPath(product.id as string, input.lotNo, crypto.randomUUID(), input.document.type as TraceDocType);
      const { error } = await sb.storage.from(TRACE_BUCKET).upload(path, input.document.bytes, { contentType: input.document.type, upsert: false });
      if (error) return { ok: false, code: 'UPLOAD_FAILED', message: `檔案上傳失敗：${error.message}` };
      uploaded = { path, name: input.document.name, type: input.document.type };
    }
    const { data, error } = await sb.rpc('save_trace_record', {
      p: {
        product_slug: input.productSlug,
        lot_no: normalizeLot(input.lotNo),
        origin: input.origin,
        supplier: input.supplier,
        received_on: input.receivedOn,
        allergens: input.allergens,
        published: input.published,
        document_path: uploaded?.path ?? null,
        document_name: uploaded?.name ?? null,
        document_type: uploaded?.type ?? null,
      },
    });
    const res = (data as Row | null) ?? null;
    if (error || !res?.ok) {
      // AC-2: never leave a file without a record.
      if (uploaded) await sb.storage.from(TRACE_BUCKET).remove([uploaded.path]);
      if (error) return { ok: false, code: 'INVALID', message: error.message };
      return { ok: false, code: res!.code as Extract<SaveTraceResult, { ok: false }>['code'], message: res!.message as string };
    }
    if (res.replaced_path) await sb.storage.from(TRACE_BUCKET).remove([res.replaced_path as string]);
    return { ok: true, id: res.id as string };
  },

  async listTraceRecords() {
    const sb = await createServerSupabase();
    const rows = must(await sb.from('trace_records').select('*, products(slug, name)').order('updated_at', { ascending: false })) as Row[];
    return rows.map(toTrace);
  },

  async findPublishedTrace(productSlug, lotNo) {
    const sb = await createServerSupabase();
    const { data: product } = await sb.from('products').select('id').eq('slug', productSlug).maybeSingle();
    if (!product) return null;
    const { data } = await sb
      .from('trace_records')
      .select('*, products(slug, name)')
      .eq('product_id', product.id as string)
      .eq('lot_no', normalizeLot(lotNo))
      .eq('published', true)
      .maybeSingle();
    return data ? toTrace(data as Row) : null;
  },

  async getTraceDocument(recordId): Promise<TraceDocument | null> {
    // RLS: anyone sees published records and their files; staff also see drafts.
    const sb = await createServerSupabase();
    const { data } = await sb.from('trace_records').select('document_path').eq('id', recordId).maybeSingle();
    if (!data) return null;
    const { data: signed } = await sb.storage.from(TRACE_BUCKET).createSignedUrl(data.document_path as string, 60 * 10);
    return signed ? { kind: 'url', url: signed.signedUrl } : null;
  },

  async listNotificationDeliveries(opts) {
    // Staff only (RLS on notification_deliveries); member names come from members, which staff can read.
    const sb = await createServerSupabase();
    let q = sb
      .from('notification_deliveries')
      .select('*, notifications(member_id, kind, order_id, members(display_name), orders(number))')
      .order('created_at', { ascending: false })
      .limit(opts?.limit ?? 100);
    if (opts?.status) q = q.eq('status', opts.status);
    const rows = must(await q) as Row[];
    return rows.map((r): NotificationDelivery => {
      const n = (r.notifications as Row | null) ?? {};
      return {
        id: r.id as string,
        notificationId: r.notification_id as string,
        memberId: n.member_id as string,
        memberName: ((n.members as Row | null)?.display_name as string | undefined) || '會員',
        kind: n.kind as NotificationDelivery['kind'],
        orderId: (n.order_id as string | null) ?? null,
        orderNumber: ((n.orders as Row | null)?.number as string | undefined) ?? null,
        status: r.status as NotificationDelivery['status'],
        attempts: r.attempts as number,
        lastError: (r.last_error as string | null) ?? null,
        nextAttemptAt: (r.next_attempt_at as string | null) ?? null,
        sentAt: (r.sent_at as string | null) ?? null,
        createdAt: r.created_at as string,
      };
    });
  },

  async retryNotificationDelivery(id): Promise<RetryDeliveryResult> {
    // Runs as the signed-in staff member; retry_notification_delivery checks the role itself.
    const sb = await createServerSupabase();
    const res = must(await sb.rpc('retry_notification_delivery', { p_id: id })) as Row;
    if (!res.ok) return { ok: false, reason: res.reason as 'NOT_FOUND' | 'ALREADY_SENT' };
    return { ok: true, already: Boolean(res.already) };
  },

  async claimNotificationDeliveries(limit, now = new Date()): Promise<ClaimedDelivery[]> {
    const rows = must(await createServiceSupabase().rpc('claim_notification_deliveries', { p_limit: limit, p_now: now.toISOString() })) as Row[];
    return rows.map((r) => ({
      id: r.id as string,
      kind: r.kind as ClaimedDelivery['kind'],
      lineUserId: (r.line_user_id as string | null) ?? null,
      orderId: (r.order_id as string | null) ?? null,
      orderNumber: (r.order_number as string | null) ?? null,
      productSlug: (r.product_slug as string | null) ?? null,
      attempts: r.attempts as number,
    }));
  },

  async recordNotificationDelivery(id, outcome, now = new Date()) {
    const res = await createServiceSupabase().rpc('record_notification_delivery', {
      p_id: id,
      p_status: outcome.status,
      p_error: outcome.status === 'sent' ? undefined : outcome.error,
      p_now: now.toISOString(),
    });
    return must(res) as NotificationDelivery['status'] | 'not_found';
  },

  async hasRestockRequest(memberId, productId) {
    const sb = await createServerSupabase();
    const rows = must(await sb.from('restock_requests').select('product_id').eq('member_id', memberId).eq('product_id', productId)) as Row[];
    return rows.length > 0;
  },

  async setRestockRequest(memberId, productId, on) {
    // RLS keeps each member to their own requests and only allows products on sale.
    const sb = await createServerSupabase();
    if (!on) {
      must(await sb.from('restock_requests').delete().eq('member_id', memberId).eq('product_id', productId));
      return { ok: true };
    }
    const { error } = await sb.from('restock_requests').upsert({ member_id: memberId, product_id: productId }, { onConflict: 'member_id,product_id', ignoreDuplicates: true });
    return error ? { ok: false, message: '這項商品目前沒有販售' } : { ok: true };
  },

  async notifyRestocked() {
    // Cron only: the function is granted to the service role.
    return must(await createServiceSupabase().rpc('notify_restocked')) as number;
  },

  async previewLotRecall(lotNo) {
    // lot_recall_preview is admin only and masks phone numbers itself.
    const sb = await createServerSupabase();
    const r = must(await sb.rpc('lot_recall_preview', { p_lot_no: lotNo })) as Row | null;
    if (!r) return null;
    return {
      lotNo: r.lot_no as string,
      productName: (r.product_name as string | null) ?? '',
      orders: ((r.orders as Row[]) ?? []).map((o) => ({
        orderId: o.order_id as string,
        orderNumber: o.order_number as string,
        memberName: o.member_name as string,
        maskedPhone: o.masked_phone as string,
        productName: o.product_name as string,
        qty: o.qty as number,
      })),
      recall: r.recall ? toRecall(r.recall as Row) : null,
    };
  },

  async recallLot(lotNo, reason) {
    const sb = await createServerSupabase();
    const { data, error } = await sb.rpc('recall_lot', { p_lot_no: lotNo, p_reason: reason });
    if (error?.code === '42501') return { ok: false, code: 'FORBIDDEN', message: '只有管理者可以執行召回' };
    const r = must({ data, error }) as Row;
    if (!r.ok) return { ok: false, code: r.code as 'NOT_FOUND' | 'NO_ORDERS' | 'INVALID', message: r.message as string };
    return { ok: true, recall: toRecall(r.recall as Row), already: r.already as boolean };
  },

  async listLotRecalls() {
    const sb = await createServerSupabase();
    const rows = must(await sb.from('lot_recalls').select('*').order('created_at', { ascending: false })) as Row[];
    return rows.map(toRecall);
  },

  async listFavorites() {
    // list_my_favorites reads the signed-in member's own rows, including products taken off sale.
    const sb = await createServerSupabase();
    const rows = must(await sb.rpc('list_my_favorites')) as Row[];
    const products = await withStock(sb, rows.map((r) => toProduct(r.product as Row)));
    return products.map((product, i) => ({ product, favoritedAt: rows[i]!.favorited_at as string }));
  },

  async setFavorite(memberId, productId, on) {
    // RLS keeps each member to their own rows and only lets them save products on sale.
    const sb = await createServerSupabase();
    if (!on) {
      must(await sb.from('favorites').delete().eq('member_id', memberId).eq('product_id', productId));
      return { ok: true };
    }
    const { error } = await sb.from('favorites').upsert({ member_id: memberId, product_id: productId }, { onConflict: 'member_id,product_id', ignoreDuplicates: true });
    return error ? { ok: false, message: '這項商品目前沒有販售，不能收藏' } : { ok: true };
  },

  async listMemberTickets(memberId) {
    // RLS limits the rows to the signed-in member (or staff).
    const sb = await createServerSupabase();
    const rows = must(await sb.from('redemption_tickets').select('*').eq('member_id', memberId).order('created_at', { ascending: false })) as Row[];
    return rows.map(toTicket);
  },

  async redeemTicket(code, _staffId, commit): Promise<TicketLookup> {
    // Runs as the signed-in staff member; redeem_ticket checks the role and uses the ticket once.
    const sb = await createServerSupabase();
    const res = must(await sb.rpc('redeem_ticket', { p_code: code, p_commit: commit })) as Row;
    if (res.status === 'not_found') return { status: 'not_found' };
    return { status: res.status as Exclude<TicketLookup['status'], 'not_found'>, ticket: toTicket(res.ticket as Row), memberName: (res.member_name as string) ?? '' };
  },

  async issueTicket(input): Promise<IssueTicketResult> {
    // Runs as the signed-in admin; issue_ticket checks the role itself.
    const sb = await createServerSupabase();
    const res = must(
      await sb.rpc('issue_ticket', { p: { title: input.title, description: input.description, ends_at: input.endsAt }, p_phone: input.phone || null }),
    ) as Row;
    return res.ok ? { ok: true, issued: res.issued as number } : { ok: false, message: res.message as string };
  },

  async listReviews(filter = {}) {
    // RLS: everyone reads visible reviews; the author and staff also read hidden ones.
    const sb = await createServerSupabase();
    let q = sb.from('product_reviews').select('*, products(slug, name)').order('created_at', { ascending: false }).limit(filter.limit ?? 200);
    if (!filter.includeHidden) q = q.eq('is_hidden', false);
    if (filter.productId) q = q.eq('product_id', filter.productId);
    if (filter.orderId) q = q.eq('order_id', filter.orderId);
    if (filter.memberId) q = q.eq('member_id', filter.memberId);
    return (must(await q) as Row[]).map(toReview);
  },

  async submitReview(input): Promise<SubmitReviewResult> {
    // Runs as the signed-in member; submit_review takes the member from auth.uid(), not from input.
    const sb = await createServerSupabase();
    const res = must(
      await sb.rpc('submit_review', { p_order: input.orderId, p_product: input.productId, p_rating: input.rating, p_body: input.body }),
    ) as Row;
    if (!res.ok) return { ok: false, code: res.code as Extract<SubmitReviewResult, { ok: false }>['code'], message: res.message as string };
    return { ok: true, id: res.id as string, created: res.created as boolean };
  },

  async moderateReview(input) {
    // Runs as the signed-in staff member; moderate_review checks the role itself.
    const sb = await createServerSupabase();
    const res = must(await sb.rpc('moderate_review', { p_id: input.id, p_hidden: input.hidden, p_reason: input.reason, p_reply: input.reply })) as Row;
    return res.ok ? { ok: true } : { ok: false, message: res.message as string };
  },

  async listMemberCoupons(memberId) {
    // RLS limits the rows to the signed-in member (or staff).
    const sb = await createServerSupabase();
    const rows = must(
      await sb.from('member_coupons').select('*, coupons(*)').eq('member_id', memberId).order('granted_at', { ascending: false }),
    ) as Row[];
    return rows.map(
      (r): MemberCoupon => ({
        id: r.id as string,
        memberId: r.member_id as string,
        status: r.status as MemberCoupon['status'],
        orderId: (r.order_id as string | null) ?? null,
        grantedAt: r.granted_at as string,
        usedAt: (r.used_at as string | null) ?? null,
        coupon: toCoupon(r.coupons as Row),
      }),
    );
  },

  async issueCoupon(input): Promise<IssueCouponResult> {
    // Runs as the signed-in admin; issue_coupon checks the role itself.
    const sb = await createServerSupabase();
    const { data, error } = await sb.rpc('issue_coupon', {
      p_coupon: {
        code: input.code,
        title: input.title,
        kind: input.kind,
        value: input.value,
        max_discount: input.maxDiscount,
        min_subtotal: input.minSubtotal,
        category: input.category,
        ends_at: input.endsAt,
      },
      p_phone: input.phone ?? undefined,
    });
    if (error) return { ok: false, message: error.code === '23514' ? '優惠券內容不符規則（例如折扣比例要在 1–90% 之間）' : error.message };
    const res = data as Row;
    if (!res.ok) return { ok: false, message: res.message as string };
    return { ok: true, couponId: res.coupon_id as string, issued: res.issued as number };
  },

  async listCoupons() {
    const sb = await createServerSupabase();
    const coupons = must(await sb.from('coupons').select('*').order('created_at', { ascending: false })) as Row[];
    const held = must(await sb.from('member_coupons').select('coupon_id, status')) as Row[];
    return coupons.map((r) => {
      const mine = held.filter((h) => h.coupon_id === r.id);
      return { coupon: toCoupon(r), issued: mine.length, used: mine.filter((h) => h.status === 'used').length };
    });
  },

  async listPreorderCampaigns(opts) {
    const sb = await createServerSupabase();
    let q = sb.from('preorder_campaigns').select(CAMPAIGN_SELECT).order('closes_at', { ascending: false });
    if (!opts?.all) q = q.eq('is_active', true);
    return (must(await q) as Row[]).map(toCampaign);
  },

  async getPreorderCampaign(id) {
    const sb = await createServerSupabase();
    const { data } = await sb.from('preorder_campaigns').select(CAMPAIGN_SELECT).eq('id', id).eq('is_active', true).maybeSingle();
    return data ? toCampaign(data as Row) : null;
  },

  async placePreorder(input) {
    const sb = await createServerSupabase();
    const res = must(
      await sb.rpc('place_preorder', {
        p_campaign: input.campaignId,
        p_lines: input.lines,
        p_pickup_on: input.pickupOn,
        p_options: { invoice: input.invoice ?? { type: 'member' } },
      }),
    ) as Row;
    if (!res.ok) {
      return {
        ok: false,
        code: res.code as Extract<PlacePreorderResult, { ok: false }>['code'],
        message: res.message as string,
        slug: (res.slug as string | undefined) ?? undefined,
        remaining: (res.remaining as number | undefined) ?? undefined,
      };
    }
    if (input.termsVersion) {
      must(await sb.rpc('record_terms_consent', { p_order: res.order_id, p_version: input.termsVersion }));
    }
    const order = await orderById(sb, res.order_id as string);
    if (!order) throw new Error('Order created but not readable');
    return { ok: true, order };
  },

  async savePreorderCampaign(input) {
    const sb = await createServerSupabase();
    const res = must(
      await sb.rpc('save_preorder_campaign', {
        p: {
          title: input.title,
          opens_at: input.opensAt,
          closes_at: input.closesAt,
          early_until: input.earlyUntil ?? '',
          pickup_from: input.pickupFrom,
          pickup_to: input.pickupTo,
          items: input.items.map((i) => ({ slug: i.slug, early_price: i.earlyPrice ?? '', quota: i.quota })),
        },
      }),
    ) as Row;
    return res.ok ? { ok: true, id: res.id as string } : { ok: false, message: res.message as string };
  },

  async setPreorderActive(id, active) {
    const sb = await createServerSupabase();
    const res = must(await sb.rpc('save_preorder_campaign', { p: { id, is_active: active } })) as Row;
    return res.ok ? { ok: true } : { ok: false, message: res.message as string };
  },

  async listAddonOffers(opts) {
    const sb = await createServerSupabase();
    let q = sb.from('addon_offers').select('*, products(slug, name, price, is_active, status)');
    if (!opts?.all) q = q.eq('is_active', true);
    const rows = must(await q) as Row[];
    return rows
      .filter((r) => opts?.all || ((r.products as Row | null)?.is_active && (r.products as Row).status === 'ready'))
      .map((r): AddonOffer => {
        const p = (r.products as Row | null) ?? {};
        return {
          productId: r.product_id as string,
          slug: p.slug as string,
          name: p.name as string,
          price: p.price as number,
          addonPrice: r.addon_price as number,
          maxQty: r.max_qty as number,
          isActive: r.is_active as boolean,
        };
      });
  },

  async saveAddonOffer(input) {
    const sb = await createServerSupabase();
    const res = must(
      await sb.rpc('save_addon_offer', { p_slug: input.slug, p_price: input.addonPrice, p_max: input.maxQty, p_active: input.isActive }),
    ) as Row;
    return res.ok ? { ok: true } : { ok: false, message: res.message as string };
  },

  async listPromotions(opts) {
    const sb = await createServerSupabase();
    // RLS shows shoppers only running promotions; admins see all of them.
    let q = sb.from('promotions').select('*, products(name)').order('ends_at');
    if (!opts?.all) {
      const now = new Date().toISOString();
      q = q.eq('is_active', true).lte('starts_at', now).gt('ends_at', now);
    }
    return (must(await q) as Row[]).map(toPromotion);
  },

  async savePromotion(input) {
    const sb = await createServerSupabase();
    const res = must(
      await sb.rpc('save_promotion', {
        p: {
          title: input.title,
          kind: input.kind,
          threshold: input.threshold,
          value: input.value,
          gift_slug: input.giftSlug,
          gift_qty: input.giftQty,
          category: input.category,
          starts_at: input.startsAt,
          ends_at: input.endsAt,
        },
      }),
    ) as Row;
    return res.ok ? { ok: true, id: res.id as string } : { ok: false, message: res.message as string };
  },

  async setPromotionActive(id, active) {
    const sb = await createServerSupabase();
    const res = must(await sb.rpc('save_promotion', { p: { id, is_active: active } })) as Row;
    return res.ok ? { ok: true } : { ok: false, message: res.message as string };
  },

  async ensurePickupSlots(now = new Date()) {
    return must(await createServiceSupabase().rpc('ensure_pickup_slots', { p_now: now.toISOString() })) as number;
  },

  async findMemberByPhone(phone) {
    const sb = await createServerSupabase();
    const { data } = await sb.from('members').select('*').eq('phone', phone).maybeSingle();
    return data ? toMember(data as Row) : null;
  },

  async getMember(id) {
    const sb = await createServerSupabase();
    const { data } = await sb.from('members').select('*').eq('id', id).maybeSingle();
    return data ? toMember(data as Row) : null;
  },

  async listMemberOrders(memberId) {
    const sb = await createServerSupabase();
    const rows = must(await sb.from('orders').select(ORDER_SELECT).eq('member_id', memberId).order('created_at', { ascending: false })) as Row[];
    return rows.map(toOrder);
  },

  async listPointEntries(memberId): Promise<PointEntry[]> {
    const sb = await createServerSupabase();
    const rows = must(await sb.from('point_ledger').select('*').eq('member_id', memberId).order('created_at', { ascending: false })) as Row[];
    return rows.map((r) => ({
      id: r.id as string,
      memberId: r.member_id as string,
      orderId: (r.order_id as string | null) ?? null,
      delta: r.delta as number,
      reason: r.reason as string,
      kind: r.kind as PointEntry['kind'],
      createdAt: r.created_at as string,
      expiresAt: (r.expires_at as string | null) ?? null,
      remaining: (r.remaining as number | null) ?? null,
      sourceExpiresAt: (r.source_expires_at as string | null) ?? null,
      multiplierPct: (r.multiplier_pct as number | null) ?? null,
    }));
  },

  async listInboxReads(staffId) {
    // RLS: staff read only their own marks.
    const sb = await createServerSupabase();
    const rows = must(await sb.from('admin_inbox_reads').select('item_key').eq('staff_id', staffId).limit(5000)) as Row[];
    return rows.map((r) => r.item_key as string);
  },

  async markInboxRead(staffId, keys) {
    const rows = keys.filter((k) => k.length > 0 && k.length <= 120).map((k) => ({ staff_id: staffId, item_key: k }));
    if (!rows.length) return;
    const sb = await createServerSupabase();
    must(await sb.from('admin_inbox_reads').upsert(rows, { onConflict: 'staff_id,item_key', ignoreDuplicates: true }));
  },

  async listStaff() {
    // RLS: admins read every member.
    const sb = await createServerSupabase();
    const rows = must(await sb.from('members').select('id, phone, display_name, role, disabled_at').neq('role', 'customer').order('phone')) as Row[];
    return rows
      .map((r) => ({
        id: r.id as string,
        phone: (r.phone as string | null) ?? '',
        displayName: (r.display_name as string) ?? '',
        role: r.role as StaffMember['role'],
        disabledAt: (r.disabled_at as string | null) ?? null,
      }))
      .sort((a, b) => Number(Boolean(a.disabledAt)) - Number(Boolean(b.disabledAt)));
  },

  async addStaff(phone, role) {
    const normalized = normalizeTwPhone(phone);
    if (!normalized) return { ok: false, message: STAFF_ERRORS.INVALID_PHONE };
    const sb = await createServerSupabase();
    // Only an admin may go on; the function checks again.
    if (!(must(await sb.rpc('is_admin')) as boolean)) throw new Error('forbidden');
    const known = must(await sb.from('members').select('id').eq('phone', normalized).maybeSingle()) as Row | null;
    if (!known) {
      // A new phone: create the auth user (and so the member) it will sign in to with the SMS code.
      const { error } = await createServiceSupabase().auth.admin.createUser({ phone: toE164(normalized), phone_confirm: true });
      if (error) return { ok: false, message: '建立帳號失敗，請稍後再試' };
    }
    const r = must(await sb.rpc('admin_add_staff', { p_phone: normalized, p_role: role })) as Row;
    return r.ok ? { ok: true } : { ok: false, message: r.message as string };
  },

  async setStaffRole(memberId, role) {
    const sb = await createServerSupabase();
    const r = must(await sb.rpc('admin_set_staff_role', { p_member: memberId, p_role: role })) as Row;
    return r.ok ? { ok: true } : { ok: false, message: r.message as string };
  },

  async setStaffDisabled(memberId, disabled) {
    const sb = await createServerSupabase();
    const r = must(await sb.rpc('admin_set_staff_disabled', { p_member: memberId, p_disabled: disabled })) as Row;
    if (!r.ok) return { ok: false, message: r.message as string };
    // Also stop the auth user from getting new tokens; the database check already signs them out.
    await createServiceSupabase()
      .auth.admin.updateUserById(memberId, { ban_duration: disabled ? '876000h' : 'none' })
      .catch(() => undefined);
    return { ok: true };
  },

  async listAuditLog() {
    // RLS: admins only. Names come from members, which admins can read.
    const sb = await createServerSupabase();
    const rows = must(
      await sb
        .from('admin_audit_log')
        .select('*, actor:members!admin_audit_log_actor_id_fkey(display_name), review:admin_audit_reviews(created_at, reviewer:members(display_name))')
        .order('created_at', { ascending: false })
        .limit(1000),
    ) as Row[];
    return rows.map((r) => {
      const review = (Array.isArray(r.review) ? r.review[0] : r.review) as Row | null | undefined;
      return {
        id: r.id as string,
        createdAt: r.created_at as string,
        actorId: r.actor_id as string,
        actorName: ((r.actor as Row | null)?.display_name as string) || '員工',
        action: r.action as AuditAction,
        targetType: r.target_type as AuditEntry['targetType'],
        targetId: r.target_id as string,
        targetLabel: r.target_label as string,
        amount: (r.amount as number | null) ?? null,
        before: (r.before_value as string | null) ?? null,
        after: (r.after_value as string | null) ?? null,
        needsReview: r.needs_review as boolean,
        reviewedByName: review ? (((review.reviewer as Row | null)?.display_name as string) || '管理者') : null,
        reviewedAt: review ? (review.created_at as string) : null,
      };
    });
  },

  async reviewAuditEntry(id) {
    // review_audit_entry checks that the caller is an admin other than the one who acted.
    const sb = await createServerSupabase();
    const r = must(await sb.rpc('review_audit_entry', { p_id: id })) as Row;
    if (!r.ok) return { ok: false, message: r.message as string };
    return { ok: true, already: Boolean(r.already) };
  },

  async findMemberByLine(lineUserId) {
    // Before sign-in there is no member session, so the LINE callback reads with the service role.
    const row = must(await createServiceSupabase().from('members').select('*').eq('line_user_id', lineUserId).maybeSingle()) as Row | null;
    return row ? toMember(row) : null;
  },

  async bindLine(memberId, lineUserId) {
    // Only the service role may bind; the server calls this right after the phone check.
    const r = must(await createServiceSupabase().rpc('bind_member_line', { p_member: memberId, p_line_user_id: lineUserId })) as Row;
    if (!r.ok) return { ok: false, code: r.code as 'LINE_TAKEN' | 'HAS_OTHER_LINE' };
    return { ok: true };
  },

  async getReferral(memberId) {
    // my_referral_code makes the signed-in member's code on first use; RLS covers the rest.
    const sb = await createServerSupabase();
    const code = must(await sb.rpc('my_referral_code')) as string;
    const entered = must(await sb.from('referrals').select('status').eq('referee_id', memberId).maybeSingle()) as Row | null;
    const ordered = must(await sb.from('orders').select('id').eq('member_id', memberId).limit(1)) as Row[];
    const { count } = await sb.from('referrals').select('referee_id', { count: 'exact', head: true }).eq('referrer_id', memberId).eq('status', 'rewarded');
    return {
      code,
      canEnter: !entered && ordered.length === 0,
      entered: entered ? { status: entered.status as 'pending' | 'rewarded' | 'void' } : null,
      friendsRewarded: count ?? 0,
    };
  },

  async applyReferralCode(_memberId, code) {
    // apply_referral_code acts on the signed-in member only.
    const sb = await createServerSupabase();
    const r = must(await sb.rpc('apply_referral_code', { p_code: code })) as Row;
    if (!r.ok) return { ok: false, code: r.code as ReferralError, message: r.message as string };
    return { ok: true };
  },

  async getBirthday(memberId) {
    // RLS: members read their own rows.
    const sb = await createServerSupabase();
    const row = must(await sb.from('member_birthdays').select('birth_month, birth_day, changes_used').eq('member_id', memberId).maybeSingle()) as Row | null;
    const { year } = taipeiYearMonth(new Date());
    const gift = must(await sb.from('birthday_gifts').select('id').eq('member_id', memberId).eq('gift_year', year).maybeSingle()) as Row | null;
    return {
      month: (row?.birth_month as number | undefined) ?? null,
      day: (row?.birth_day as number | undefined) ?? null,
      changesLeft: row ? Math.max(BIRTHDAY_CHANGES_ALLOWED - (row.changes_used as number), 0) : BIRTHDAY_CHANGES_ALLOWED,
      giftedThisYear: Boolean(gift),
    };
  },

  async setBirthday(_memberId, month, day) {
    // set_my_birthday acts on the signed-in member only.
    const sb = await createServerSupabase();
    const r = must(await sb.rpc('set_my_birthday', { p_month: month, p_day: day })) as Row;
    if (!r.ok) return { ok: false, code: r.code as 'INVALID' | 'LOCKED', message: r.message as string };
    return { ok: true, gifted: r.gifted as boolean };
  },

  async grantBirthdayGifts(now = new Date()) {
    // Cron only: the function is granted to the service role.
    return must(await createServiceSupabase().rpc('grant_birthday_gifts', { p_now: now.toISOString() })) as number;
  },

  async getMemberTier(memberId) {
    // RLS: members read their own tier rows; admins read all.
    const sb = await createServerSupabase();
    const row = must(await sb.from('member_tiers').select('tier, spend').eq('member_id', memberId).maybeSingle()) as Row | null;
    const changes = must(
      await sb.from('member_tier_changes').select('*').eq('member_id', memberId).order('created_at', { ascending: false }).limit(20),
    ) as Row[];
    const spend = (row?.spend as number | undefined) ?? 0;
    const rule = tierRule(((row?.tier as MemberTier | undefined) ?? 'regular'));
    const next = nextTier(spend);
    return {
      tier: rule.tier,
      label: rule.label,
      multiplierPct: rule.multiplierPct,
      spend,
      next: next ? { tier: next.rule.tier, label: next.rule.label, multiplierPct: next.rule.multiplierPct, need: next.need } : null,
      changes: changes.map((c) => ({
        id: c.id as string,
        fromTier: c.from_tier as MemberTier,
        toTier: c.to_tier as MemberTier,
        spend: c.spend as number,
        reason: c.reason as string,
        createdAt: c.created_at as string,
      })),
    };
  },

  async refreshMemberTiers(now = new Date()) {
    // Cron only: the function is granted to the service role.
    return must(await createServiceSupabase().rpc('refresh_member_tiers', { p_now: now.toISOString() })) as number;
  },

  async expirePoints() {
    return must(await createServiceSupabase().rpc('expire_points')) as number;
  },

  async listNotifications(memberId): Promise<Notification[]> {
    const sb = await createServerSupabase();
    // products(slug) is null once the product is taken off sale (RLS); the notice then links to the menu.
    const rows = must(await sb.from('notifications').select('*, products(slug)').eq('member_id', memberId).order('created_at', { ascending: false }).limit(20)) as Row[];
    return rows.map((r) => ({
      id: r.id as string,
      memberId: r.member_id as string,
      kind: r.kind as Notification['kind'],
      orderId: (r.order_id as string | null) ?? null,
      pointEntryId: (r.point_entry_id as string | null) ?? null,
      productSlug: ((r.products as Row | null)?.slug as string | undefined) ?? null,
      createdAt: r.created_at as string,
    }));
  },

  async remindExpiringPoints() {
    return must(await createServiceSupabase().rpc('remind_expiring_points')) as number;
  },

  async listPickupQueue(locationId) {
    const sb = await createServerSupabase();
    const since = new Date();
    since.setHours(0, 0, 0, 0);
    const rows = must(
      await sb
        .from('orders')
        .select(`${ORDER_SELECT}, members(display_name)`)
        .eq('pickup_location_id', locationId)
        .or(`status.eq.ready_for_pickup,and(status.eq.picked_up,picked_up_at.gte.${since.toISOString()})`)
        .order('created_at'),
    ) as Row[];
    return rows.map((r) => ({ order: toOrder(r), customerName: ((r.members as Row | null)?.display_name as string) || '會員' }));
  },

  async lookupPickup(token, locationId) {
    return redeem(token, locationId, false);
  },

  async redeemPickup(token, locationId) {
    return redeem(token, locationId, true);
  },

  async findOrderForReturn(orderNumber): Promise<ReturnableOrder | null> {
    // Store staff read pickup orders through RLS; return records are staff-readable.
    const sb = await createServerSupabase();
    const { data } = await sb
      .from('orders')
      .select(`*, order_items(product_id, name, qty, unit_price, products(slug, storage_type)), members(display_name)`)
      .eq('number', orderNumber.trim())
      .maybeSingle();
    if (!data) return null;
    const row = data as Row;
    const order = toOrder(row);
    const rows = must(
      await sb
        .from('order_returns')
        .select('*, members(display_name), order_return_items(product_id, qty, condition, disposition)')
        .eq('order_id', order.id)
        .order('created_at'),
    ) as Row[];
    const nameOf = (productId: string) => order.items.find((i) => i.productId === productId)?.name ?? '';
    const returns: ReturnRecord[] = rows.map((r) => ({
      id: r.id as string,
      orderId: r.order_id as string,
      reason: r.reason as string,
      handledBy: ((r.members as Row | null)?.display_name as string) || '門市人員',
      pointsRefunded: r.points_refunded as number,
      pointsClawedBack: r.points_clawed_back as number,
      createdAt: r.created_at as string,
      items: ((r.order_return_items as Row[] | undefined) ?? []).map((i) => ({
        productId: i.product_id as string,
        name: nameOf(i.product_id as string),
        qty: i.qty as number,
        condition: i.condition as ReturnRecord['items'][number]['condition'],
        disposition: i.disposition as ReturnRecord['items'][number]['disposition'],
      })),
    }));
    const lines = ((row.order_items as Row[] | undefined) ?? []).map((i) => {
      const productId = i.product_id as string;
      const product = (i.products as Row | null) ?? {};
      return {
        productId,
        slug: product.slug as string,
        name: i.name as string,
        storageType: (product.storage_type as Product['storageType']) ?? 'frozen',
        bought: i.qty as number,
        returned: returns.flatMap((r) => r.items).filter((x) => x.productId === productId).reduce((sum, x) => sum + x.qty, 0),
      };
    });
    return { order, customerName: ((row.members as Row | null)?.display_name as string) || '會員', lines, returns };
  },

  async processPickupDeadlines(): Promise<PickupDeadlineRun> {
    const res = must(await createServiceSupabase().rpc('process_pickup_deadlines')) as Row;
    return { reminded: res.reminded as number, overdue: res.overdue as number, refunds: (res.refunds as number | undefined) ?? 0 };
  },

  async listRefunds(filter): Promise<Refund[]> {
    // Staff read every refund through RLS; members only those of their own orders.
    const sb = await createServerSupabase();
    let q = sb.from('order_refunds').select('*, orders(number), members(display_name)').order('due_at');
    if (filter?.orderId) q = q.eq('order_id', filter.orderId);
    if (filter?.openOnly) q = q.is('refunded_at', null);
    const rows = must(await q) as Row[];
    return rows.map((r) => ({
      id: r.id as string,
      orderId: r.order_id as string,
      orderNumber: ((r.orders as Row | null)?.number as string) ?? '',
      source: r.source as Refund['source'],
      returnId: (r.return_id as string | null) ?? null,
      amount: r.amount as number,
      dueAt: r.due_at as string,
      refundedAt: (r.refunded_at as string | null) ?? null,
      refundedBy: r.refunded_at ? ((r.members as Row | null)?.display_name as string) || '門市人員' : null,
      createdAt: r.created_at as string,
    }));
  },

  async markRefundPaid(refundId): Promise<MarkRefundResult> {
    // Runs as the signed-in staff member; mark_refund_paid checks the role itself.
    const sb = await createServerSupabase();
    const res = must(await sb.rpc('mark_refund_paid', { p_refund: refundId })) as Row;
    if (!res.ok) return { ok: false, reason: 'NOT_FOUND' };
    return { ok: true, alreadyPaid: Boolean(res.already) };
  },

  async registerReturn(input): Promise<RegisterReturnResult> {
    // Runs as the signed-in staff member; register_return checks the role itself.
    const sb = await createServerSupabase();
    const res = must(
      await sb.rpc('register_return', {
        p_order: input.orderId,
        p_lines: input.lines,
        p_reason: input.reason,
        p_request_key: input.requestKey,
      }),
    ) as Row;
    if (!res.ok) {
      return {
        ok: false,
        code: res.code as Extract<RegisterReturnResult, { ok: false }>['code'],
        message: res.message as string,
        slug: (res.slug as string | undefined) ?? undefined,
      };
    }
    return { ok: true, alreadyProcessed: Boolean(res.already), returnId: res.return_id as string };
  },

  async listLocations(): Promise<Location[]> {
    const sb = await createServerSupabase();
    return must(await sb.from('locations').select('*').order('id')) as Location[];
  },

  async listLots() {
    const sb = await createServerSupabase();
    const rows = must(await sb.from('inventory_lots').select('*, products(name), locations(name)').order('expires_on')) as Row[];
    return rows.map((r) => ({
      id: r.id as string,
      productId: r.product_id as string,
      locationId: r.location_id as string,
      lotNo: r.lot_no as string,
      expiresOn: r.expires_on as string,
      qty: r.qty as number,
      recalledAt: (r.recalled_at as string | null) ?? null,
      productName: ((r.products as Row | null)?.name as string) ?? '',
      locationName: ((r.locations as Row | null)?.name as string) ?? '',
    })) satisfies (InventoryLot & { productName: string; locationName: string })[];
  },

  async listAdjustments(): Promise<StockAdjustment[]> {
    const sb = await createServerSupabase();
    const rows = must(await sb.from('stock_adjustments').select('*, members(display_name)').order('created_at', { ascending: false }).limit(20)) as Row[];
    return rows.map((r) => ({
      id: r.id as string,
      lotId: r.lot_id as string,
      delta: r.delta as number,
      reason: r.reason as string,
      actor: ((r.members as Row | null)?.display_name as string) || '管理者',
      createdAt: r.created_at as string,
    }));
  },

  async adjustStock(lotId, delta, reason) {
    const sb = await createServerSupabase();
    const res = must(await sb.rpc('adjust_stock', { p_lot: lotId, p_delta: delta, p_reason: reason })) as Row;
    return { ok: Boolean(res.ok), message: res.message as string | undefined };
  },

  async updateProduct(slug, u) {
    const sb = await createServerSupabase();
    const complete = isLabelComplete(u);
    const patch: Row = {
      name: u.name,
      price: u.price,
      servings: u.servings,
      category: u.category,
      description: u.description,
      ingredients: u.ingredients,
      allergens: u.allergens,
      net_weight_g: u.netWeightG,
      storage: u.storage,
      shelf_life_days: u.shelfLifeDays,
      heating: u.heating,
      storage_type: u.storageType,
      diet_type: u.dietType,
      ingredient_origin: u.ingredientOrigin,
      made_in: u.madeIn,
      additives: u.additives,
      maker_name: u.makerName,
      maker_phone: u.makerPhone,
      maker_address: u.makerAddress,
      liability_insurance_no: u.liabilityInsuranceNo,
      food_business_reg_no: u.foodBusinessRegNo,
      status: complete ? 'ready' : 'draft',
    };
    if (!complete) patch.is_active = false;
    const data = must(await sb.from('products').update(patch).eq('slug', slug).select('*').single()) as Row;
    return toProduct(data);
  },

  async setProductActive(slug, active) {
    const sb = await createServerSupabase();
    const { error } = await sb.from('products').update({ is_active: active }).eq('slug', slug);
    if (error) return { ok: false, message: active ? '食品標示未填完，無法上架' : error.message };
    return { ok: true };
  },

  async listAllOrders(): Promise<AdminOrderRow[]> {
    const sb = await createServerSupabase();
    // The latest 100 orders, plus every order still waiting for its transfer: staff must be able to
    // find and confirm those (back-office list and notifications) however many orders came after.
    const query = () => sb.from('orders').select(`${ORDER_SELECT}, members(display_name)`).order('created_at', { ascending: false });
    const [pending, latest] = await Promise.all([query().eq('status', 'pending_payment'), query().limit(100)]);
    const byId = new Map([...(must(latest) as Row[]), ...(must(pending) as Row[])].map((r) => [r.id as string, r]));
    const rows = [...byId.values()].sort((a, b) => new Date(b.created_at as string).getTime() - new Date(a.created_at as string).getTime());
    return rows.map((r) => ({ order: toOrder(r), customerName: ((r.members as Row | null)?.display_name as string) || '會員' }));
  },

  async logChatTurn(turn) {
    // Service role only (see the migration): the caller already rate-limited and resolved the member.
    must(
      await createServiceSupabase().rpc('log_chat_turn', {
        p_session: turn.sessionId,
        p_member: turn.memberId,
        p_question: turn.question,
        p_answer: turn.answer,
        p_intent: turn.intent,
        p_tier: turn.tier,
        p_needs_followup: turn.needsFollowup,
        p_latency_ms: turn.latencyMs ?? 0,
      }),
    );
  },

  async listChatTurns(opts = {}) {
    const sb = await createServerSupabase();
    let q = sb.from('chat_turns').select('*').order('created_at', { ascending: false }).limit(opts.limit ?? 200);
    if (opts.followupOnly) q = q.eq('needs_followup', true).is('followed_up_at', null);
    return (must(await q) as Row[]).map(toChatTurn);
  },

  async markChatFollowedUp(turnId) {
    const sb = await createServerSupabase();
    return must(await sb.rpc('mark_chat_followed_up', { p_turn: turnId })) as boolean;
  },

  async getAnalyticsSource(sinceIso, opts = {}): Promise<AnalyticsSource> {
    const sb = opts.asService ? createServiceSupabase() : await createServerSupabase();
    const LIMIT = 10_000;
    const [orders, products, lots, points, returns, refunds] = await Promise.all([
      sb.from('orders').select(ORDER_SELECT).gte('created_at', sinceIso).order('created_at').limit(LIMIT),
      sb.from('products').select('*'),
      sb.from('inventory_lots').select('*'),
      sb.from('point_ledger').select('*').gte('created_at', sinceIso).limit(LIMIT),
      sb.from('order_returns').select('id, order_id, created_at, order_return_items(product_id, qty)').gte('created_at', sinceIso).limit(LIMIT),
      sb.from('order_refunds').select('*, orders(number)').is('refunded_at', null),
    ]);
    // 30.3 alerts: staff go through stock_alert_snapshot (checks the role); the
    // token-protected API has no signed-in user, so the service role reads _stock_alerts.
    const alerts = await sb.rpc(opts.asService ? '_stock_alerts' : 'stock_alert_snapshot', { p_now: new Date().toISOString() });
    // chat_turns arrives with #76's migration; a missing table just means no follow-ups.
    const chat = await sb.from('chat_turns').select('id', { count: 'exact', head: true }).eq('needs_followup', true).is('followed_up_at', null);
    return {
      sample: false,
      orders: (must(orders) as Row[]).map(toOrder),
      products: (must(products) as Row[]).map(toProduct),
      lots: (must(lots) as Row[]).map((l) => ({
        id: l.id as string,
        productId: l.product_id as string,
        locationId: l.location_id as string,
        lotNo: l.lot_no as string,
        expiresOn: l.expires_on as string,
        qty: l.qty as number,
      })),
      pointEntries: (must(points) as Row[]).map(toPointEntry),
      returns: (must(returns) as Row[]).map(
        (r): AnalyticsReturn => ({
          id: r.id as string,
          orderId: r.order_id as string,
          createdAt: r.created_at as string,
          items: ((r.order_return_items as Row[] | undefined) ?? []).map((i) => ({ productId: i.product_id as string, qty: i.qty as number })),
        }),
      ),
      refunds: (must(refunds) as Row[]).map((r) => ({
        id: r.id as string,
        orderId: r.order_id as string,
        orderNumber: ((r.orders as Row | null)?.number as string) ?? '',
        source: r.source as Refund['source'],
        returnId: (r.return_id as string | null) ?? null,
        amount: r.amount as number,
        dueAt: r.due_at as string,
        refundedAt: (r.refunded_at as string | null) ?? null,
        refundedBy: null,
        createdAt: r.created_at as string,
      })),
      openChatFollowups: chat.error ? 0 : (chat.count ?? 0),
      stockAlerts: (must(alerts) as Row[]).map(toStockAlert),
    };
  },

  async tableStats(): Promise<TableStat[]> {
    const sb = await createServerSupabase();
    return Promise.all(
      STATUS_TABLES.map(async ({ table, label, layer, at }) => {
        const head = await sb.from(table).select('*', { count: 'exact', head: true });
        if (head.error) return { table, label, layer, rows: null, latestAt: null, ok: false, error: head.error.message };
        let latestAt: string | null = null;
        if (at) {
          const last = await sb.from(table).select(at).order(at, { ascending: false }).limit(1).maybeSingle();
          latestAt = ((last.data as Row | null)?.[at] as string | undefined) ?? null;
        }
        return { table, label, layer, rows: head.count ?? 0, latestAt, ok: true };
      }),
    );
  },
};

async function redeem(token: string, locationId: string, commit: boolean): Promise<RedeemResult> {
  const sb = await createServerSupabase();
  const res = must(await sb.rpc('redeem_pickup', { p_token: token, p_location: locationId, p_commit: commit })) as Row;
  if (res.status === 'not_found') return { status: 'not_found' };
  const order = await orderById(sb, res.order_id as string);
  if (!order) return { status: 'not_found' };
  if (res.status === 'no_stock') return { status: 'no_stock', order, missing: String(res.missing) };
  return { status: res.status as 'ok' | 'already' | 'not_ready' | 'overdue', order };
}
