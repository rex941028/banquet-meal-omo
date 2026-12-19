// Domain types shared by every package. Money is always integer TWD.

export type Role = 'customer' | 'staff' | 'admin';
/** Orders are paid by bank transfer and confirmed by staff (spec 31.2, 32.3). */
export type PaymentMethod = 'transfer';
export type LocationType = 'warehouse' | 'store';
export type ProductStatus = 'draft' | 'ready';

export type OrderStatus =
  | 'pending_payment'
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
  /** 營養標示全文（每 100 公克），沒有提供時是空字串。 */
  nutrition: string;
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

export interface Order {
  id: string;
  number: string;
  memberId: string | null;
  status: OrderStatus;
  paymentMethod: PaymentMethod | null;
  subtotal: number;
  pointsUsed: number;
  total: number;
  pickupLocationId: string | null;
  pickupToken: string | null;
  pickedUpAt: string | null;
  createdAt: string;
  expiresAt: string | null;
  items: OrderItem[];
}

/** earn/refund/adjust credits open an expiring balance; redeem/expire/clawback spend it. */
export type PointKind = 'earn' | 'redeem' | 'refund' | 'expire' | 'clawback' | 'adjust';

export interface PointEntry {
  id: string;
  memberId: string;
  orderId: string | null;
  delta: number;
  reason: string;
  kind: PointKind;
  createdAt: string;
  /** Credits only: when the points of this credit expire. */
  expiresAt: string | null;
  /** Credits only: points of this credit not yet spent or expired. */
  remaining: number | null;
  /** Debits only: latest expiry among the credits this debit consumed. */
  sourceExpiresAt: string | null;
}

export interface Notification {
  id: string;
  memberId: string;
  kind: 'ready_for_pickup';
  orderId: string | null;
  createdAt: string;
}

export interface StockAdjustment {
  id: string;
  lotId: string;
  delta: number;
  reason: string;
  actor: string;
  createdAt: string;
}
