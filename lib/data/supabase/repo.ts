import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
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
import type { AvailableLotOption, CommitResult, CreateOrderResult, RedeemResult } from '@/types/contracts';
import { createServerSupabase, createServiceSupabase } from '@/lib/data/supabase/server';
import { isLabelComplete } from '@/lib/products/label';
import type { AdminOrderRow, EventStats, Repo } from '../repo';

type Row = Record<string, unknown>;

const ORDER_SELECT = '*, order_items(product_id, name, qty, unit_price)';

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
    tone: r.tone as string,
    imageUrl: (r.image_url as string | null) ?? null,
    status: r.status as Product['status'],
    isActive: r.is_active as boolean,
  };
}

function toOrder(r: Row): Order {
  const items = (r.order_items as Row[] | undefined) ?? [];
  return {
    id: r.id as string,
    number: r.number as string,
    memberId: (r.member_id as string | null) ?? null,
    channel: r.channel as Order['channel'],
    eventId: (r.event_id as string | null) ?? null,
    fulfillment: r.fulfillment as Order['fulfillment'],
    status: r.status as OrderStatus,
    paymentMethod: (r.payment_method as Order['paymentMethod']) ?? null,
    subtotal: r.subtotal as number,
    shippingFee: r.shipping_fee as number,
    discount: r.discount as number,
    pointsUsed: r.points_used as number,
    total: r.total as number,
    pickupLocationId: (r.pickup_location_id as string | null) ?? null,
    pickupToken: (r.pickup_token as string | null) ?? null,
    pickedUpAt: (r.picked_up_at as string | null) ?? null,
    shippingAddress: (r.shipping_address as Order['shippingAddress']) ?? null,
    createdAt: r.created_at as string,
    expiresAt: (r.expires_at as string | null) ?? null,
    transferConfirmedBy: (r.transfer_confirmed_by as string | null) ?? null,
    transferConfirmedAt: (r.transfer_confirmed_at as string | null) ?? null,
    transferNote: (r.transfer_note as string | null) ?? null,
    pickupSlotId: (r.pickup_slot_id as string | null) ?? null,
    pickupSlotLabel: (r.pickup_slot_label as string | null) ?? null,
    temperatureChecked: Boolean(r.temperature_checked),
    boundLotNo: (r.bound_lot_no as string | null) ?? null,
    items: items.map((i) => ({
      productId: i.product_id as string,
      name: i.name as string,
      qty: i.qty as number,
      unitPrice: i.unit_price as number,
    })),
  };
}

function toEvent(r: Row): BanquetEvent {
  return {
    id: r.id as string,
    venue: r.venue as string,
    coupleName: r.couple_name as string,
    eventDate: r.event_date as string,
    discountAmount: r.discount_amount as number,
    validUntil: r.valid_until as string,
    featuredSlugs: (r.featured_slugs as string[]) ?? [],
  };
}

function toMember(r: Row): Member {
  return {
    id: r.id as string,
    phone: (r.phone as string | null) ?? '',
    displayName: r.display_name as string,
    role: r.role as Member['role'],
    points: r.points as number,
  };
}

function toReview(r: Row): ProductReview {
  const ev = r.events as Row | null | undefined;
  return {
    id: r.id as string,
    productId: r.product_id as string,
    orderId: r.order_id as string,
    memberId: r.member_id as string,
    authorName: r.author_name as string,
    rating: r.rating as number,
    comment: r.comment as string,
    eventCoupleName: (ev?.couple_name as string | null | undefined) ?? null,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
  };
}

function toVoucher(r: Row): Voucher {
  const loc = r.locations as Row | null | undefined;
  return {
    id: r.id as string,
    code: r.code as string,
    kind: r.kind as Voucher['kind'],
    status: r.status as Voucher['status'],
    memberId: r.member_id as string,
    orderId: (r.order_id as string | null) ?? null,
    locationId: (r.location_id as string | null) ?? null,
    locationName: (loc?.name as string | null | undefined) ?? null,
    slotLabel: (r.slot_label as string) ?? '門市營業時間內',
    title: r.title as string,
    rules: (r.rules as string) ?? '',
    validUntil: r.valid_until as string,
    issuedAt: r.issued_at as string,
    usedAt: (r.used_at as string | null) ?? null,
    usedBy: (r.used_by as string | null) ?? null,
    boundLotNo: (r.bound_lot_no as string | null) ?? null,
    temperatureChecked: Boolean(r.temperature_checked),
    failureReason: (r.failure_reason as string | null) ?? null,
  };
}

function must<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

async function withStock(sb: SupabaseClient, products: Product[]): Promise<ProductWithStock[]> {
  const avail = must(await sb.rpc('product_availability')) as Row[];
  return products.map((p) => {
    const byLoc: Record<string, number> = {};
    for (const a of avail.filter((x) => x.product_id === p.id)) byLoc[a.location_id as string] = a.available as number;
    return { ...p, availableByLocation: byLoc, available: Object.values(byLoc).reduce((s, n) => s + n, 0) };
  });
}

async function orderById(sb: SupabaseClient, id: string): Promise<Order | null> {
  const { data } = await sb.from('orders').select(ORDER_SELECT).eq('id', id).maybeSingle();
  return data ? toOrder(data as Row) : null;
}

export const supabaseRepo: Repo = {
  mode: 'supabase',

  async listProducts(opts) {
    const sb = await createServerSupabase();
    let q = sb.from('products').select('*').order('created_at').order('id');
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

  async getEvent(id) {
    const sb = await createServerSupabase();
    const { data } = await sb.from('events').select('*').eq('id', id).maybeSingle();
    return data ? toEvent(data as Row) : null;
  },

  async placeOrder(input): Promise<CreateOrderResult> {
    const sb = await createServerSupabase();
    const res = must(
      await sb.rpc('place_order', {
        p_lines: input.lines,
        p_fulfillment: input.fulfillment,
        p_event_id: input.eventId,
        p_use_points: input.usePoints,
        p_payment_method: input.paymentMethod,
        p_address: input.shippingAddress,
        p_channel: input.channel,
        p_pickup_slot_id: input.pickupSlotId ?? null,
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
    const order = await orderById(sb, res.order_id as string);
    if (!order) throw new Error('Order created but not readable');
    return { ok: true, order };
  },

  async getOrder(id) {
    return orderById(await createServerSupabase(), id);
  },

  async getOrderByTradeNo(no) {
    const sb = createServiceSupabase();
    const { data } = await sb.from('orders').select(ORDER_SELECT).eq('number', no).maybeSingle();
    return data ? toOrder(data as Row) : null;
  },

  async commitPayment(n): Promise<CommitResult> {
    const sb = createServiceSupabase();
    const res = must(await sb.rpc('commit_payment', { p_trade_no: n.merchantTradeNo, p_amount: n.tradeAmount, p_raw: n.raw })) as Row;
    if (!res.ok) return { ok: false, reason: res.reason as 'NOT_FOUND' | 'AMOUNT_MISMATCH' | 'NOT_PENDING' };
    const { data } = await sb.from('orders').select(ORDER_SELECT).eq('id', res.order_id as string).single();
    return { ok: true, order: toOrder(data as Row), alreadyProcessed: Boolean(res.already) };
  },

  async failPayment() {
    // Holds expire through release_expired(); nothing to do on a single failed attempt.
  },

  async releaseExpired() {
    return must(await createServiceSupabase().rpc('release_expired')) as number;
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

  async updateMemberName(memberId, displayName) {
    const trimmed = displayName.trim();
    if (!trimmed) return { ok: false, message: '請填寫顯示名稱' };
    if (trimmed.length > 20) return { ok: false, message: '顯示名稱不可超過 20 字' };
    const sb = await createServerSupabase();
    const { error } = await sb.from('members').update({ display_name: trimmed }).eq('id', memberId);
    if (error) return { ok: false, message: error.message };
    return { ok: true };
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
      createdAt: r.created_at as string,
    }));
  },

  async listNotifications(memberId): Promise<Notification[]> {
    const sb = await createServerSupabase();
    const rows = must(await sb.from('notifications').select('*').eq('member_id', memberId).order('created_at', { ascending: false }).limit(20)) as Row[];
    return rows.map((r) => ({
      id: r.id as string,
      memberId: r.member_id as string,
      kind: r.kind as Notification['kind'],
      orderId: (r.order_id as string | null) ?? null,
      message: (r.message as string | undefined) ?? '',
      linkPath: (r.link_path as string | null) ?? null,
      createdAt: r.created_at as string,
      readAt: (r.read_at as string | null) ?? null,
    }));
  },

  async markNotificationRead(memberId, notificationId) {
    const sb = await createServerSupabase();
    must(
      await sb
        .from('notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('id', notificationId)
        .eq('member_id', memberId)
        .is('read_at', null),
    );
  },

  async markAllNotificationsRead(memberId) {
    const sb = await createServerSupabase();
    must(
      await sb
        .from('notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('member_id', memberId)
        .is('read_at', null),
    );
  },

  async listMemberVouchers(memberId): Promise<Voucher[]> {
    const sb = await createServerSupabase();
    const rows = must(
      await sb
        .from('vouchers')
        .select('*, locations(name)')
        .eq('member_id', memberId)
        .order('issued_at', { ascending: false }),
    ) as Row[];
    return rows.map(toVoucher);
  },

  async listPickupQueue(locationId) {
    const sb = await createServerSupabase();
    const since = new Date();
    since.setHours(0, 0, 0, 0);
    const rows = must(
      await sb
        .from('orders')
        .select(`${ORDER_SELECT}, members!orders_member_id_fkey(display_name)`)
        .eq('pickup_location_id', locationId)
        .neq('channel', 'store')
        .or(`status.eq.ready_for_pickup,and(status.eq.picked_up,picked_up_at.gte.${since.toISOString()})`)
        .order('created_at'),
    ) as Row[];
    return rows.map((r) => ({ order: toOrder(r), customerName: ((r.members as Row | null)?.display_name as string) || '會員' }));
  },

  async listPendingTransfers(): Promise<AdminOrderRow[]> {
    const sb = await createServerSupabase();
    const { data, error } = await sb.rpc('list_pending_transfers');
    if (error) return [];
    const rows = Array.isArray(data) ? (data as Array<{ order: Row; customer_name?: string }>) : [];
    return rows.map((r) => ({
      order: toOrder({ ...r.order, order_items: r.order.items ?? [] }),
      customerName: r.customer_name || '會員',
    }));
  },

  async confirmBankTransfer(orderId, _staffId, note) {
    const sb = await createServerSupabase();
    const { data, error } = await sb.rpc('confirm_bank_transfer', {
      p_order: orderId,
      p_note: note ?? null,
    });
    if (error) return { ok: false, message: error.code === '42501' ? '無權限確認入帳' : error.message };
    const res = data as Row;
    if (!res.ok) {
      return { ok: false, reason: res.reason as string | undefined, message: (res.message as string) || '確認入帳失敗' };
    }
    return { ok: true, already: Boolean(res.already), voucherCode: (res.voucher_code as string | null) ?? undefined };
  },

  async staffCancelTransferOrder(orderId, _staffId, note) {
    const sb = await createServerSupabase();
    const { data, error } = await sb.rpc('staff_cancel_transfer_order', {
      p_order: orderId,
      p_note: note ?? null,
    });
    if (error) return { ok: false, message: error.code === '42501' ? '無權限取消此訂單' : error.message };
    const res = data as Row;
    if (!res.ok) return { ok: false, message: (res.message as string) || '取消失敗' };
    return { ok: true, already: Boolean(res.already) };
  },

  async reissueOrderVoucher(orderId) {
    const sb = await createServerSupabase();
    const { data, error } = await sb.rpc('reissue_order_voucher', { p_order: orderId });
    if (error) return { ok: false, message: error.code === '42501' ? '無權限補發憑證' : error.message };
    const res = data as Row;
    if (!res.ok) return { ok: false, message: (res.message as string) || '補發失敗' };
    return { ok: true, already: Boolean(res.already), voucherCode: res.voucher_code as string };
  },

  async lookupPickup(token, locationId) {
    return redeem(token, locationId, false);
  },

  async redeemPickup(token, locationId, _staffId, opts) {
    return redeem(token, locationId, true, opts);
  },

  async lookupPosMember(phone) {
    const sb = await createServerSupabase();
    const res = must(await sb.rpc('lookup_member_for_pos', { p_phone: phone })) as Row;
    if (!res.found) return null;
    return {
      displayName: (res.display_name as string) ?? '',
      points: (res.points as number) ?? 0,
    };
  },

  async posSale(lines, locationId, memberPhone, _staffId, usePoints = false) {
    const sb = await createServerSupabase();
    const res = must(
      await sb.rpc('pos_sale', {
        p_lines: lines,
        p_location: locationId,
        p_member_phone: memberPhone,
        p_use_points: Boolean(usePoints),
      }),
    ) as Row;
    if (!res.ok) return { ok: false, message: res.message as string };
    const order = await orderById(sb, res.order_id as string);
    return { ok: true, order: order!, member: null };
  },

  async listLocations(): Promise<Location[]> {
    const sb = await createServerSupabase();
    return must(await sb.from('locations').select('*').order('id')) as Location[];
  },

  async listPickupSlots(locationId: string): Promise<PickupSlot[]> {
    const sb = await createServerSupabase();
    const rows = must(
      await sb.from('pickup_slots').select('*').eq('location_id', locationId).order('slot_date').order('id'),
    ) as Row[];
    return rows.map((r) => ({
      id: r.id as string,
      locationId: r.location_id as string,
      slotDate: r.slot_date as string,
      label: r.label as string,
      capacity: r.capacity as number,
      reserved: r.reserved as number,
      isOpen: Boolean(r.is_open),
    }));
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
      origin: (r.origin as string | undefined) ?? '',
      supplier: (r.supplier as string | undefined) ?? '',
      inspectedOn: (r.inspected_on as string | null | undefined) ?? null,
      productName: ((r.products as Row | null)?.name as string) ?? '',
      locationName: ((r.locations as Row | null)?.name as string) ?? '',
    })) satisfies (InventoryLot & { productName: string; locationName: string })[];
  },

  async getLotTrace(lotNo: string): Promise<LotTrace | null> {
    const sb = await createServerSupabase();
    const { data, error } = await sb.rpc('get_lot_trace', { p_lot_no: lotNo });
    if (error || !data) return null;
    const r = data as Row;
    const p = (r.product as Row | undefined) ?? {};
    return {
      lotNo: r.lot_no as string,
      origin: (r.origin as string) || '台灣在地嚴選',
      supplier: (r.supplier as string) || '喜宴好味中央廚房嚴選供應鏈',
      inspectedOn: (r.inspected_on as string | null) ?? null,
      expiresOn: r.expires_on as string,
      isExpired: Boolean(r.is_expired),
      product: {
        slug: p.slug as string,
        name: p.name as string,
        category: (p.category as string) ?? '',
        servings: (p.servings as string) ?? '',
        netWeightG: (p.net_weight_g as number | null) ?? null,
        storage: (p.storage as string) ?? '',
        shelfLifeDays: (p.shelf_life_days as number | null) ?? null,
        ingredients: (p.ingredients as string[]) ?? [],
        allergens: (p.allergens as string[]) ?? [],
        heating: (p.heating as string[]) ?? [],
      },
    };
  },

  async getLatestLotNoForProduct(productId: string): Promise<string | null> {
    const sb = await createServerSupabase();
    const { data, error } = await sb.rpc('get_latest_lot_no_for_product', { p_product: productId });
    if (error || !data) return null;
    return data as string;
  },

  async createLot(input) {
    const sb = await createServerSupabase();
    const res = must(
      await sb.rpc('create_inventory_lot', {
        p_product: input.productId,
        p_location: input.locationId,
        p_lot_no: input.lotNo,
        p_expires_on: input.expiresOn,
        p_qty: input.qty,
        p_origin: input.origin ?? '',
        p_supplier: input.supplier ?? '',
        p_inspected_on: input.inspectedOn ?? null,
      }),
    ) as Row;
    if (!res.ok) return { ok: false, message: (res.message as string | undefined) ?? '新增批號失敗' };
    const row = must(await sb.from('inventory_lots').select('*').eq('id', res.lot_id as string).single()) as Row;
    return {
      ok: true,
      lot: {
        id: row.id as string,
        productId: row.product_id as string,
        locationId: row.location_id as string,
        lotNo: row.lot_no as string,
        expiresOn: row.expires_on as string,
        qty: row.qty as number,
        origin: (row.origin as string | undefined) ?? '',
        supplier: (row.supplier as string | undefined) ?? '',
        inspectedOn: (row.inspected_on as string | null | undefined) ?? null,
      },
    };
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

  async createProduct(input) {
    const sb = await createServerSupabase();
    const slug = input.slug.trim().toLowerCase();
    const complete = isLabelComplete(input);
    const { data, error } = await sb
      .from('products')
      .insert({
        slug,
        name: input.name,
        price: input.price,
        servings: input.servings,
        category: input.category,
        description: input.description,
        ingredients: input.ingredients,
        allergens: input.allergens,
        net_weight_g: input.netWeightG,
        storage: input.storage,
        shelf_life_days: input.shelfLifeDays,
        heating: input.heating,
        tone: input.tone ?? '#8E3B2A',
        image_url: input.imageUrl ?? null,
        status: complete ? 'ready' : 'draft',
        is_active: false,
      })
      .select('*')
      .single();
    if (error) {
      if (error.code === '23505') return { ok: false, message: '這個商品代碼已被使用，請換一個' };
      return { ok: false, message: error.message };
    }
    return { ok: true, product: toProduct(data as Row) };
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
      status: complete ? 'ready' : 'draft',
    };
    if (u.imageUrl !== undefined) patch.image_url = u.imageUrl;
    if (!complete) patch.is_active = false;
    const data = must(await sb.from('products').update(patch).eq('slug', slug).select('*').single()) as Row;
    return toProduct(data);
  },

  async setProductActive(slug, active) {
    const sb = await createServerSupabase();
    const { error } = await sb.from('products').update({ is_active: active }).eq('slug', slug);
    if (error) {
      if (error.message.includes('PRODUCT_NO_STOCK')) {
        return { ok: false, message: '尚無未過期可售庫存，請先新增進貨批號再上架' };
      }
      if (error.message.includes('PRODUCT_PRICE_INVALID')) {
        return { ok: false, message: '售價必須大於 NT$0 才可上架' };
      }
      return { ok: false, message: active ? '食品標示未填完，無法上架' : error.message };
    }
    return { ok: true };
  },

  async listProductReviews(productId: string): Promise<ProductReview[]> {
    const sb = await createServerSupabase();
    const rows = must(
      await sb
        .from('product_reviews')
        .select('*, events(couple_name)')
        .eq('product_id', productId)
        .order('created_at', { ascending: false }),
    ) as Row[];
    return rows.map(toReview);
  },

  async listReviewSummaries(): Promise<Record<string, ReviewSummary>> {
    const sb = await createServerSupabase();
    const rows = must(await sb.from('product_reviews').select('product_id, rating')) as Row[];
    const grouped = new Map<string, { sum: number; count: number }>();
    for (const r of rows) {
      const productId = r.product_id as string;
      const curr = grouped.get(productId) ?? { sum: 0, count: 0 };
      curr.sum += r.rating as number;
      curr.count += 1;
      grouped.set(productId, curr);
    }
    const result: Record<string, ReviewSummary> = {};
    for (const [productId, { sum, count }] of grouped) {
      result[productId] = { productId, count, averageRating: Math.round((sum / count) * 10) / 10 };
    }
    return result;
  },

  async listOrderReviews(orderId: string): Promise<ProductReview[]> {
    const sb = await createServerSupabase();
    const rows = must(
      await sb.from('product_reviews').select('*, events(couple_name)').eq('order_id', orderId),
    ) as Row[];
    return rows.map(toReview);
  },

  async submitReview({ orderId, productId, rating, comment }) {
    const sb = await createServerSupabase();
    const { data, error } = await sb.rpc('submit_product_review', {
      p_order_id: orderId,
      p_product_id: productId,
      p_rating: rating,
      p_comment: comment,
    });
    if (error) {
      return { ok: false, message: error.code === '42501' ? '無權限評價此訂單' : error.message };
    }
    const res = data as Row;
    if (!res.ok) {
      return { ok: false, message: (res.message as string) || '送出評價失敗' };
    }
    const saved = must(
      await sb.from('product_reviews').select('*, events(couple_name)').eq('id', res.review_id as string).single(),
    ) as Row;
    return { ok: true, review: toReview(saved) };
  },

  async listAllOrders(opts?: { limit?: number }): Promise<AdminOrderRow[]> {
    const sb = await createServerSupabase();
    const limit = opts?.limit ?? 100;
    const rows = must(await sb.from('orders').select(`${ORDER_SELECT}, members!orders_member_id_fkey(display_name)`).order('created_at', { ascending: false }).limit(limit)) as Row[];
    return rows.map((r) => ({ order: toOrder(r), customerName: ((r.members as Row | null)?.display_name as string) || '現場顧客' }));
  },

  async getAdminOrder(orderId: string): Promise<AdminOrderRow | null> {
    const sb = await createServerSupabase();
    const { data } = await sb.from('orders').select(`${ORDER_SELECT}, members!orders_member_id_fkey(display_name)`).eq('id', orderId).maybeSingle();
    if (!data) return null;
    const r = data as Row;
    return { order: toOrder(r), customerName: ((r.members as Row | null)?.display_name as string) || '現場顧客' };
  },

  async advanceOrder(orderId, to) {
    const sb = await createServerSupabase();
    const res = must(await sb.rpc('advance_order', { p_order: orderId, p_to: to })) as Row;
    return { ok: Boolean(res.ok), message: res.message as string | undefined };
  },

  async cancelOrder(orderId) {
    const sb = await createServerSupabase();
    const { data, error } = await sb.rpc('cancel_order', { p_order: orderId });
    if (error) return { ok: false, message: error.code === '42501' ? '無權限取消此訂單' : error.message };
    const res = data as Row;
    return { ok: Boolean(res.ok), message: res.message as string | undefined };
  },

  async refundOrder(orderId) {
    const sb = await createServerSupabase();
    const { data, error } = await sb.rpc('refund_order', { p_order: orderId });
    if (error) return { ok: false, message: error.code === '42501' ? '無權限執行退款' : error.message };
    const res = data as Row;
    return { ok: Boolean(res.ok), restocked: Boolean(res.restocked), message: res.message as string | undefined };
  },

  async listEventStats(): Promise<EventStats[]> {
    const sb = await createServerSupabase();
    const events = (must(await sb.from('events').select('*').order('event_date', { ascending: false })) as Row[]).map(toEvent);
    const orders = must(
      await sb.from('orders').select('event_id, total').not('event_id', 'is', null).not('status', 'in', '(pending_payment,cancelled,refunded)'),
    ) as Row[];
    return events.map((event) => {
      const mine = orders.filter((o) => o.event_id === event.id);
      return { event, orders: mine.length, revenue: mine.reduce((s, o) => s + (o.total as number), 0) };
    });
  },

  async createEvent(input) {
    const sb = await createServerSupabase();
    const id = input.id ?? `ev-${input.eventDate.replace(/-/g, '')}-${Math.random().toString(36).slice(2, 6)}`;
    const data = must(
      await sb
        .from('events')
        .insert({
          id,
          venue: input.venue,
          couple_name: input.coupleName,
          event_date: input.eventDate,
          discount_amount: input.discountAmount,
          valid_until: input.validUntil,
          featured_slugs: input.featuredSlugs,
        })
        .select('*')
        .single(),
    ) as Row;
    return toEvent(data);
  },
};

async function redeem(
  token: string,
  locationId: string,
  commit: boolean,
  opts?: { lotNo?: string; tempOk?: boolean },
): Promise<RedeemResult> {
  const sb = await createServerSupabase();
  const res = must(
    await sb.rpc('redeem_pickup', {
      p_token: token,
      p_location: locationId,
      p_commit: commit,
      p_lot_no: opts?.lotNo ?? null,
      p_temp_ok: Boolean(opts?.tempOk),
    }),
  ) as Row;
  if (res.status === 'not_found') return { status: 'not_found' };
  const order = await orderById(sb, res.order_id as string);
  if (!order) return { status: 'not_found' };
  if (res.status === 'invalid_temp' || res.status === 'invalid_lot') {
    return { status: res.status, order, message: (res.message as string) || '核銷驗證未通過' };
  }
  const voucher = res.voucher_id
    ? await sb
        .from('vouchers')
        .select('*, locations(name)')
        .eq('id', res.voucher_id as string)
        .maybeSingle()
        .then((r) => (r.data ? toVoucher(r.data as Row) : null))
    : null;
  if (res.status === 'ok' && !commit) {
    const productIds = order.items.map((i) => i.productId);
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const { data: lotRows } = await sb
      .from('inventory_lots')
      .select('lot_no, expires_on, qty')
      .eq('location_id', locationId)
      .in('product_id', productIds)
      .gt('qty', 0)
      .gte('expires_on', today)
      .order('expires_on');
    const availableLots: AvailableLotOption[] = ((lotRows as Row[] | null) ?? []).map((l) => ({
      lotNo: l.lot_no as string,
      expiresOn: l.expires_on as string,
      qty: l.qty as number,
    }));
    return { status: 'ok', order, voucher, availableLots };
  }
  return { status: res.status as 'ok' | 'already' | 'wrong_store' | 'expired' | 'not_ready', order, voucher };
}
