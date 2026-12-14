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
import type { CartLine, CommitResult, CreateOrderInput, CreateOrderResult, PaymentNotification, RedeemResult } from '@/types/contracts';

export interface LabelUpdate {
  name: string;
  price: number;
  servings: string;
  category: string;
  description: string;
  ingredients: string[];
  allergens: string[];
  netWeightG: number | null;
  storage: string;
  shelfLifeDays: number | null;
  heating: string[];
  imageUrl?: string | null;
}

export interface CreateProductInput extends LabelUpdate {
  slug: string;
  tone?: string;
}

export interface CreateLotInput {
  productId: string;
  locationId: string;
  lotNo: string;
  expiresOn: string;
  qty: number;
  origin?: string;
  supplier?: string;
  inspectedOn?: string | null;
}

export type PosSaleResult =
  | { ok: true; order: Order; member: Member | null }
  | { ok: false; message: string };

export interface PosMemberPreview {
  displayName: string;
  points: number;
}

export interface PickupQueueItem {
  order: Order;
  customerName: string;
}

export interface AdminOrderRow {
  order: Order;
  customerName: string;
}

export interface EventStats {
  event: BanquetEvent;
  orders: number;
  revenue: number;
}

/**
 * Data access contract. Two drivers implement it: `supabase` (production,
 * every write goes through a Postgres function) and `memory` (demo mode).
 */
export interface Repo {
  readonly mode: 'supabase' | 'memory';

  // Catalog (package A1)
  listProducts(opts?: { includeInactive?: boolean }): Promise<ProductWithStock[]>;
  getProduct(slug: string): Promise<ProductWithStock | null>;

  // Reviews
  listProductReviews(productId: string): Promise<ProductReview[]>;
  listReviewSummaries(): Promise<Record<string, ReviewSummary>>;
  listOrderReviews(orderId: string): Promise<ProductReview[]>;
  submitReview(input: {
    orderId: string;
    productId: string;
    memberId: string;
    rating: number;
    comment: string;
  }): Promise<{ ok: true; review: ProductReview } | { ok: false; message: string }>;

  // Events (package B2)
  getEvent(id: string): Promise<BanquetEvent | null>;

  // Orders & payments (package A2)
  placeOrder(input: CreateOrderInput): Promise<CreateOrderResult>;
  getOrder(id: string): Promise<Order | null>;
  getOrderByTradeNo(merchantTradeNo: string): Promise<Order | null>;
  commitPayment(n: PaymentNotification): Promise<CommitResult>;
  failPayment(merchantTradeNo: string): Promise<void>;
  releaseExpired(now?: Date): Promise<number>;

  // Members & points (package B1)
  findMemberByPhone(phone: string): Promise<Member | null>;
  getMember(id: string): Promise<Member | null>;
  updateMemberName(memberId: string, displayName: string): Promise<{ ok: boolean; message?: string }>;
  listMemberOrders(memberId: string): Promise<Order[]>;
  listPointEntries(memberId: string): Promise<PointEntry[]>;
  listNotifications(memberId: string): Promise<Notification[]>;
  markNotificationRead(memberId: string, notificationId: string): Promise<void>;
  markAllNotificationsRead(memberId: string): Promise<void>;
  listMemberVouchers(memberId: string): Promise<Voucher[]>;

  // Store (package B3) & Transfer Confirmation
  listPickupQueue(locationId: string): Promise<PickupQueueItem[]>;
  listPendingTransfers(): Promise<AdminOrderRow[]>;
  confirmBankTransfer(
    orderId: string,
    staffId: string,
    note?: string,
  ): Promise<{ ok: true; already: boolean; voucherCode?: string } | { ok: false; reason?: string; message: string }>;
  staffCancelTransferOrder(
    orderId: string,
    staffId: string,
    note?: string,
  ): Promise<{ ok: true; already: boolean } | { ok: false; message: string }>;
  reissueOrderVoucher(
    orderId: string,
    staffId: string,
  ): Promise<{ ok: true; already: boolean; voucherCode: string } | { ok: false; message: string }>;
  lookupPickup(token: string, locationId: string): Promise<RedeemResult>;
  redeemPickup(
    token: string,
    locationId: string,
    staffId: string,
    opts?: { lotNo?: string; tempOk?: boolean },
  ): Promise<RedeemResult>;
  lookupPosMember(phone: string): Promise<PosMemberPreview | null>;
  posSale(lines: CartLine[], locationId: string, memberPhone: string | null, staffId: string, usePoints?: boolean): Promise<PosSaleResult>;

  // Admin & Traceability
  listLocations(): Promise<Location[]>;
  listPickupSlots(locationId: string): Promise<PickupSlot[]>;
  listLots(): Promise<(InventoryLot & { productName: string; locationName: string })[]>;
  getLotTrace(lotNo: string): Promise<LotTrace | null>;
  getLatestLotNoForProduct(productId: string): Promise<string | null>;
  createLot(input: CreateLotInput, actorId: string): Promise<{ ok: true; lot: InventoryLot } | { ok: false; message: string }>;
  listAdjustments(): Promise<StockAdjustment[]>;
  adjustStock(lotId: string, delta: number, reason: string, actorId: string): Promise<{ ok: boolean; message?: string }>;
  createProduct(input: CreateProductInput): Promise<{ ok: true; product: Product } | { ok: false; message: string }>;
  updateProduct(slug: string, update: LabelUpdate): Promise<Product>;
  setProductActive(slug: string, active: boolean): Promise<{ ok: boolean; message?: string }>;
  listAllOrders(opts?: { limit?: number }): Promise<AdminOrderRow[]>;
  getAdminOrder(orderId: string): Promise<AdminOrderRow | null>;
  advanceOrder(orderId: string, to: OrderStatus): Promise<{ ok: boolean; message?: string }>;
  cancelOrder(orderId: string, actorId: string, isAdmin: boolean): Promise<{ ok: boolean; message?: string }>;
  refundOrder(orderId: string, actorId: string): Promise<{ ok: boolean; restocked?: boolean; message?: string }>;
  listEventStats(): Promise<EventStats[]>;
  createEvent(input: Omit<BanquetEvent, 'id'> & { id?: string }): Promise<BanquetEvent>;
}

/** Allowed manual transitions from the admin order screen. */
export const NEXT_STATUS: Partial<Record<OrderStatus, OrderStatus>> = {
  paid: 'preparing',
  preparing: 'shipped',
  shipped: 'delivered',
};
