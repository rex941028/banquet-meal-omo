// Domain types shared by every package. Money is always integer TWD.

export type Role = 'customer' | 'staff' | 'admin';
export type Channel = 'online' | 'qr' | 'store';
export type Fulfillment = 'delivery' | 'pickup';
export type PaymentMethod = 'bank_transfer' | 'card' | 'atm' | 'cvs';
export type LocationType = 'warehouse' | 'store';
export type ProductStatus = 'draft' | 'ready';
export type VoucherKind = 'pickup' | 'redemption' | 'coupon';
export type VoucherStatus = 'active' | 'used' | 'expired' | 'void' | 'issue_failed';

export type OrderStatus =
  | 'pending_payment'
  | 'paid'
  | 'preparing'
  | 'shipped'
  | 'delivered'
  | 'ready_for_pickup'
  | 'picked_up'
  | 'cancelled'
  | 'refunded';

export interface Product {
  id: string;
  slug: string;
  name: string;
  category: string;
  description: string;
  price: number;
  servings: string;
  netWeightG: number | null;
  ingredients: string[];
  allergens: string[];
  storage: string;
  shelfLifeDays: number | null;
  heating: string[];
  tone: string;
  imageUrl: string | null;
  status: ProductStatus;
  isActive: boolean;
}

/** Product as shown to shoppers: carries sellable stock, never lot details. */
export interface ProductWithStock extends Product {
  available: number;
  availableByLocation: Record<string, number>;
}

export interface Location {
  id: string;
  type: LocationType;
  name: string;
}

export interface InventoryLot {
  id: string;
  productId: string;
  locationId: string;
  lotNo: string;
  expiresOn: string;
  qty: number;
  origin?: string;
  supplier?: string;
  inspectedOn?: string | null;
}

export interface PickupSlot {
  id: string;
  locationId: string;
  slotDate: string;
  label: string;
  capacity: number;
  reserved: number;
  isOpen: boolean;
}

export interface LotTrace {
  lotNo: string;
  origin: string;
  supplier: string;
  inspectedOn: string | null;
  expiresOn: string;
  isExpired: boolean;
  product: {
    slug: string;
    name: string;
    category: string;
    servings: string;
    netWeightG: number | null;
    storage: string;
    shelfLifeDays: number | null;
    ingredients: string[];
    allergens: string[];
    heating: string[];
  };
}

export interface BanquetEvent {
  id: string;
  venue: string;
  coupleName: string;
  eventDate: string;
  discountAmount: number;
  validUntil: string;
  featuredSlugs: string[];
}

export interface Member {
  id: string;
  phone: string;
  displayName: string;
  role: Role;
  points: number;
}

export interface OrderItem {
  productId: string;
  name: string;
  qty: number;
  unitPrice: number;
}

export interface ShippingAddress {
  recipient: string;
  city: string;
  district: string;
  line: string;
}

export interface Order {
  id: string;
  number: string;
  memberId: string | null;
  channel: Channel;
  eventId: string | null;
  fulfillment: Fulfillment;
  status: OrderStatus;
  paymentMethod: PaymentMethod | null;
  subtotal: number;
  shippingFee: number;
  discount: number;
  pointsUsed: number;
  total: number;
  pickupLocationId: string | null;
  pickupToken: string | null;
  pickedUpAt: string | null;
  shippingAddress: ShippingAddress | null;
  createdAt: string;
  expiresAt: string | null;
  transferConfirmedBy?: string | null;
  transferConfirmedAt?: string | null;
  transferNote?: string | null;
  pickupSlotId?: string | null;
  pickupSlotLabel?: string | null;
  temperatureChecked?: boolean;
  boundLotNo?: string | null;
  items: OrderItem[];
}

export interface PointEntry {
  id: string;
  memberId: string;
  orderId: string | null;
  delta: number;
  reason: string;
  createdAt: string;
}

export interface Notification {
  id: string;
  memberId: string;
  kind: 'order_paid' | 'ready_for_pickup' | 'shipped' | 'voucher_issued' | 'order_cancelled';
  orderId: string | null;
  message?: string;
  linkPath?: string | null;
  createdAt: string;
  readAt: string | null;
}

export interface Voucher {
  id: string;
  code: string;
  kind: VoucherKind;
  status: VoucherStatus;
  memberId: string;
  orderId: string | null;
  locationId: string | null;
  locationName?: string | null;
  slotLabel: string;
  title: string;
  rules: string;
  validUntil: string;
  issuedAt: string;
  usedAt: string | null;
  usedBy: string | null;
  boundLotNo: string | null;
  temperatureChecked: boolean;
  failureReason: string | null;
}

export interface StockAdjustment {
  id: string;
  lotId: string;
  delta: number;
  reason: string;
  actor: string;
  createdAt: string;
}

export interface ProductReview {
  id: string;
  productId: string;
  orderId: string;
  memberId: string;
  authorName: string;
  rating: number;
  comment: string;
  eventCoupleName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReviewSummary {
  productId: string;
  count: number;
  averageRating: number;
}
