// Domain types shared by every package. Money is always integer TWD.
import type { InvoiceInfo } from '@/lib/orders/invoice';

/** 補充 US-14.4: viewer (報表檢視) only reads the reports. */
export type Role = 'customer' | 'staff' | 'admin' | 'viewer';
/** Orders are paid by bank transfer and confirmed by staff (spec 31.2, 32.3). */
export type PaymentMethod = 'transfer';
export type LocationType = 'warehouse' | 'store';
export type ProductStatus = 'draft' | 'ready';
/** Decides how a return is handled (spec 31.4): frozen items never go back on sale. */
export type StorageType = 'frozen' | 'ambient' | 'goods';
/** 葷素標示（12.19）；空字串代表還沒填。 */
export type DietType = '' | 'meat' | 'vegan' | 'ovo' | 'lacto' | 'lacto_ovo' | 'five_pungent';
export type ReturnCondition = 'frozen' | 'unopened' | 'opened' | 'intact' | 'damaged';
export type ReturnDisposition = 'restock' | 'quarantine';

export type OrderStatus =
  | 'pending_payment'
  | 'ready_for_pickup'
  | 'picked_up'
  | 'returned'
  | 'overdue'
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
  /** 12.19 法定食品資訊；空字串（或空陣列）代表還沒填，缺任何一項就不能上架。 */
  dietType: DietType;
  ingredientOrigin: string;
  madeIn: string;
  /** 沒有使用食品添加物時是 ['無']。 */
  additives: string[];
  makerName: string;
  makerPhone: string;
  makerAddress: string;
  liabilityInsuranceNo: string;
  foodBusinessRegNo: string;
  storageType: StorageType;
  tone: string;
  imageUrl: string | null;
  status: ProductStatus;
  isActive: boolean;
}

/** Product as shown to shoppers: carries sellable stock, never lot details. */
export interface ProductWithStock extends Product {
  available: number;
  availableByLocation: Record<string, number>;
  /** US-12.2: set for a bundle; its stock comes from these components. */
  bundleItems?: BundleItem[];
  /** US-12.1: an open preorder campaign that sells this product. */
  preorder?: { campaignId: string; title: string; closesAt: string; remaining: number };
}

/** US-12.1: one product of a preorder campaign. */
export interface PreorderItem {
  productId: string;
  slug: string;
  name: string;
  price: number;
  earlyPrice: number | null;
  quota: number;
  sold: number;
}

/** US-12.1: a preorder campaign (年節預購). */
export interface PreorderCampaign {
  id: string;
  title: string;
  opensAt: string;
  closesAt: string;
  earlyUntil: string | null;
  /** YYYY-MM-DD, Taipei. */
  pickupFrom: string;
  pickupTo: string;
  isActive: boolean;
  items: PreorderItem[];
}

/** US-12.2: one component of a bundle. */
export interface BundleItem {
  productId: string;
  slug: string;
  name: string;
  qty: number;
}

/** US-12.2: a product offered at an add-on price at checkout. */
export interface AddonOffer {
  productId: string;
  slug: string;
  name: string;
  price: number;
  addonPrice: number;
  maxQty: number;
  isActive: boolean;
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
  /** US-13.2: set once the lot is recalled; a recalled lot is never sold or reserved again. */
  recalledAt?: string | null;
}

export interface Member {
  id: string;
  phone: string;
  displayName: string;
  role: Role;
  points: number;
  /** 4.1: set once the member links LINE; LINE messages go here. */
  lineUserId?: string | null;
  /** 補充 US-14.4: a disabled staff account counts as signed out. */
  disabledAt?: string | null;
}

export interface OrderItem {
  productId: string;
  name: string;
  qty: number;
  unitPrice: number;
  /** US-12.2: what a bundle line contained when ordered. */
  components?: { name: string; qty: number }[] | null;
  /** US-12.2: units of this line bought at the add-on price. */
  addonQty?: number;
}

/** Spec 6.3: an automatic cart promotion. */
export interface Promotion {
  id: string;
  title: string;
  kind: 'spend_off' | 'qty_off' | 'spend_gift';
  /** TWD for spend kinds, number of items for qty_off. */
  threshold: number;
  /** TWD off; 0 for a gift. */
  value: number;
  giftProductId: string | null;
  giftName: string | null;
  giftQty: number;
  /** Product category it counts; null for every product. */
  category: string | null;
  startsAt: string;
  endsAt: string;
  isActive: boolean;
}

/** Spec 6.3: the free gift an order came with. */
export interface OrderGift {
  productId: string;
  name: string;
  qty: number;
}

/** Spec 21.2: a coupon definition. */
export interface Coupon {
  id: string;
  code: string;
  title: string;
  kind: 'amount' | 'percent';
  /** TWD for amount; percent off for percent (10 = 9 折). */
  value: number;
  maxDiscount: number | null;
  minSubtotal: number;
  /** Product category the coupon is limited to; null for every product. */
  category: string | null;
  startsAt: string;
  endsAt: string;
  isActive: boolean;
}

/** Spec 21.2: one coupon in a member's wallet. */
export interface MemberCoupon {
  id: string;
  memberId: string;
  status: 'available' | 'used';
  orderId: string | null;
  grantedAt: string;
  usedAt: string | null;
  coupon: Coupon;
}

/** Spec 31.7: a pickup time slot with a quota at one store. */
export interface PickupSlot {
  id: string;
  locationId: string;
  startsAt: string;
  endsAt: string;
  capacity: number;
  booked: number;
}

export interface Order {
  id: string;
  number: string;
  memberId: string | null;
  status: OrderStatus;
  paymentMethod: PaymentMethod | null;
  subtotal: number;
  pointsUsed: number;
  /** Spec 6.3: the automatic promotion, applied before the coupon. */
  promotionTitle: string | null;
  promotionDiscount: number;
  gifts: OrderGift[];
  /** US-12.2: what the add-on prices saved. */
  addonDiscount: number;
  /** US-12.1: set for a preorder; pickupOn is YYYY-MM-DD (Taipei). */
  preorder?: { campaignId: string; title: string; pickupOn: string } | null;
  /** Spec 21.15: coupon discount, applied before points. */
  discount: number;
  total: number;
  pickupLocationId: string | null;
  pickupToken: string | null;
  pickedUpAt: string | null;
  /** Set when the transfer is confirmed: the customer must pick up before this moment (spec 31.6). */
  pickupDueAt: string | null;
  /** Spec 31.7: the chosen pickup slot, if any. */
  pickupSlot: { id: string; startsAt: string; endsAt: string } | null;
  /** Spec 11.10: e-invoice choice; only the field of the chosen type is set. */
  invoice: InvoiceInfo;
  createdAt: string;
  expiresAt: string | null;
  /** US-11.1 AC-3: terms version agreed to at checkout and when; null on orders placed before it existed. */
  termsVersion?: string | null;
  termsAcceptedAt?: string | null;
  items: OrderItem[];
}

/** 32.1: a redemption ticket (兌換券) the member shows at the store counter. */
export interface RedemptionTicket {
  id: string;
  memberId: string;
  /** RD + 6 digits; the QR carries this. */
  code: string;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string;
  status: 'available' | 'used';
  usedAt: string | null;
  createdAt: string;
}

/** 21.3: a member's review of a dish from an order they picked up; 21.8: staff may hide it and reply. */
export interface ProductReview {
  id: string;
  orderId: string;
  productId: string;
  productSlug: string;
  productName: string;
  memberId: string;
  /** Masked name shown to others (「陳**」). */
  authorLabel: string;
  /** 1–5. */
  rating: number;
  body: string;
  isHidden: boolean;
  hiddenReason: string | null;
  reply: string | null;
  repliedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** earn/refund/adjust credits open an expiring balance; redeem/expire/clawback spend it. */
export type PointKind = 'earn' | 'redeem' | 'refund' | 'expire' | 'clawback' | 'adjust' | 'birthday' | 'referral';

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
  /** 21.1: earn entries only, the tier multiplier in percent used for this order (100 = base rate). */
  multiplierPct?: number | null;
}

export interface Notification {
  id: string;
  memberId: string;
  kind: 'ready_for_pickup' | 'pickup_reminder' | 'pickup_overdue' | 'points_expiring' | 'back_in_stock' | 'lot_recall' | 'birthday_gift' | 'referral_reward';
  orderId: string | null;
  /** points_expiring only: the credit the reminder is about. */
  pointEntryId?: string | null;
  /** back_in_stock only (US-12.3): the product that is on sale again. Null once it is taken off sale. */
  productSlug?: string | null;
  createdAt: string;
}

/** 4.1 (#44): the LINE copy of one notification. */
export interface NotificationDelivery {
  id: string;
  notificationId: string;
  memberId: string;
  memberName: string;
  kind: Notification['kind'];
  orderId: string | null;
  orderNumber: string | null;
  status: 'pending' | 'sent' | 'failed' | 'skipped';
  attempts: number;
  lastError: string | null;
  nextAttemptAt: string | null;
  sentAt: string | null;
  createdAt: string;
}

/** 12.10 (#45): the traceability record of one product lot, shown by 31.3. */
export interface TraceRecord {
  id: string;
  productId: string;
  productSlug: string;
  productName: string;
  lotNo: string;
  origin: string;
  supplier: string;
  receivedOn: string;
  allergens: string[];
  documentName: string;
  documentType: string;
  published: boolean;
  updatedAt: string;
}

/** US-07: a product that can be ordered in bulk as a wedding gift box. */
export interface GiftBox {
  product: ProductWithStock;
  minOrderQty: number;
  leadDays: number;
  /** Boxes the venue can still promise, over every location. */
  supply: number;
}

/** US-07.3: a request the venue confirms by hand; no online payment. */
export interface GiftRequest {
  id: string;
  number: string;
  productName: string;
  qty: number;
  unitPrice: number;
  subtotal: number;
  wantedOn: string;
  contactName: string;
  contactPhone: string;
  note: string;
  status: 'pending' | 'confirmed' | 'declined';
  createdAt: string;
}

export type RefundSource = 'return' | 'overdue';

/** Money owed back to a customer (order_refunds). Paid by hand, then marked by staff. */
export interface Refund {
  id: string;
  orderId: string;
  orderNumber: string;
  source: RefundSource;
  returnId: string | null;
  amount: number;
  dueAt: string;
  refundedAt: string | null;
  refundedBy: string | null;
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

export interface ReturnItem {
  productId: string;
  name: string;
  qty: number;
  condition: ReturnCondition;
  disposition: ReturnDisposition;
}

/** One registered return (spec 31.4). Never edited or deleted once written. */
export interface ReturnRecord {
  id: string;
  orderId: string;
  reason: string;
  handledBy: string;
  pointsRefunded: number;
  pointsClawedBack: number;
  createdAt: string;
  items: ReturnItem[];
}

/** One question and answer from the AI customer service (spec 22.1, 22.10). Text is already PII-masked. */
export interface ChatTurn {
  id: string;
  sessionId: string;
  memberId: string | null;
  question: string;
  answer: string;
  intent: string;
  tier: 0 | 1 | 2 | 3;
  needsFollowup: boolean;
  latencyMs: number | null;
  followedUpAt: string | null;
  createdAt: string;
}

export type NewChatTurn = Omit<ChatTurn, 'id' | 'followedUpAt' | 'createdAt'>;

/** 3.2 (#86): a product the member saved, with its current price and stock. Inactive products stay listed. */
export interface FavoriteItem {
  product: ProductWithStock;
  favoritedAt: string;
}

/** US-13.2 (#96): one picked-up order that took units of a lot. */
export interface RecallOrderRow {
  orderId: string;
  orderNumber: string;
  memberName: string;
  /** Masked like 0912-***-678. */
  maskedPhone: string;
  productName: string;
  qty: number;
}

/** US-13.2: a recall, written once and never changed. */
export interface LotRecall {
  id: string;
  lotNo: string;
  productName: string;
  reason: string;
  recalledByName: string;
  ordersCount: number;
  membersNotified: number;
  /** Open orders whose reserved units moved to other lots, and those still short. */
  reservationsMoved: number;
  ordersShort: number;
  createdAt: string;
}

/** US-13.2: what a lot number finds before (or after) the recall. */
export interface LotRecallPreview {
  lotNo: string;
  productName: string;
  orders: RecallOrderRow[];
  recall: LotRecall | null;
}

/** 21.1 (#90): a member's tier, worked out from net spend over the last 12 months. */
export interface MemberTierStatus {
  tier: 'regular' | 'silver' | 'gold';
  label: string;
  multiplierPct: number;
  /** Net spend (integer TWD) of picked-up orders in the last 12 months, after return refunds. */
  spend: number;
  next: { tier: 'regular' | 'silver' | 'gold'; label: string; multiplierPct: number; need: number } | null;
  changes: TierChange[];
}

/** 21.1: one tier change; written only when the tier actually moves. */
export interface TierChange {
  id: string;
  fromTier: 'regular' | 'silver' | 'gold';
  toTier: 'regular' | 'silver' | 'gold';
  spend: number;
  reason: string;
  createdAt: string;
}

/** US-04.5 (#91): the member's birthday and this year's gift. */
export interface BirthdayStatus {
  month: number | null;
  day: number | null;
  /** Changes still allowed after the first entry. */
  changesLeft: number;
  /** The gift was already given this (Taipei) year. */
  giftedThisYear: boolean;
}

/** 21.14 (#92): the member's own code, and the code they entered as a new member. */
export interface ReferralStatus {
  code: string;
  /** True while the member has never ordered and has not entered a code. */
  canEnter: boolean;
  entered: { status: 'pending' | 'rewarded' | 'void' } | null;
  /** Friends whose first pickup rewarded this member. */
  friendsRewarded: number;
}

/** 補充 US-14.1 (#135): one back-office action, written by the database and never changed. */
export type AuditAction = 'payment_confirmed' | 'pickup_redeemed' | 'refund_paid' | 'price_changed' | 'lot_created' | 'stock_adjusted' | 'role_changed';
export interface AuditEntry {
  id: string;
  createdAt: string;
  actorId: string;
  actorName: string;
  action: AuditAction;
  targetType: 'order' | 'refund' | 'product' | 'lot' | 'member';
  targetId: string;
  /** What staff recognise: order number, product slug, lot number or phone. */
  targetLabel: string;
  amount: number | null;
  before: string | null;
  after: string | null;
  needsReview: boolean;
  reviewedByName: string | null;
  reviewedAt: string | null;
}

/** 補充 US-14.4 (#138): one row of the staff list. */
export interface StaffMember {
  id: string;
  phone: string;
  displayName: string;
  role: Exclude<Role, 'customer'>;
  disabledAt: string | null;
}
