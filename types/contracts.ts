// Cross-domain contracts between package A (transactions & inventory) and
// package B (members & store pickup). Change only with the architect's review.
import type { InvoiceInput } from '@/lib/orders/invoice';
import type { RedemptionTicket, Order, ReturnCondition, ReturnDisposition, ReturnRecord, StorageType } from './domain';

export interface CartLine {
  slug: string;
  qty: number;
}

export interface CreateOrderInput {
  memberId: string;
  lines: CartLine[];
  usePoints: boolean;
  /** US-11.1 AC-3: the terms version the customer ticked at checkout (lib/content/policies.ts). */
  termsVersion?: string;
  /** Spec 31.7: the pickup slot to book; optional for orders placed without one. */
  slotId?: string;
  /** Spec 21.15: a coupon from the member's own wallet (member_coupons.id). */
  memberCouponId?: string;
  /** US-12.2: checkout add-ons, priced by addon_offers. */
  addons?: CartLine[];
  /** Spec 11.10: defaults to the member carrier when omitted. */
  invoice?: InvoiceInput;
  /** Spec 31.2 AC-3: made when the checkout page opens; a resubmission returns the same order. Omitted = always a new order. */
  requestKey?: string;
}

export type CreateOrderErrorCode =
  | 'INVALID_INVOICE'
  | 'COUPON_INVALID'
  | 'SLOT_FULL'
  | 'SLOT_INVALID'
  | 'EMPTY_CART'
  | 'OUT_OF_STOCK'
  | 'PRODUCT_UNAVAILABLE'
  | 'POINTS_EXCEEDED'
  | 'ADDON_INVALID'
  | 'ADDON_NEEDS_MAIN';

export type CreateOrderResult =
  | { ok: true; order: Order }
  | { ok: false; code: CreateOrderErrorCode; message: string; slug?: string; remaining?: number };

/** Staff confirm a bank transfer against the order total (spec 11.5, 32.3). */
export interface PaymentConfirmation {
  orderId: string;
  amount: number;
  staffId: string;
}

export type CommitResult =
  | { ok: true; order: Order; alreadyProcessed: boolean }
  | { ok: false; reason: 'NOT_FOUND' | 'AMOUNT_MISMATCH' | 'NOT_PENDING' };

export type RedeemResult =
  | { status: 'ok'; order: Order }
  | { status: 'already'; order: Order }
  | { status: 'not_ready'; order: Order }
  | { status: 'overdue'; order: Order }
  /** A preorder whose goods are not in the store's stock yet (US-12.1); `missing` says what and how many. */
  | { status: 'no_stock'; order: Order; missing: string }
  | { status: 'not_found' };

/** A member cancels their own order while the transfer is pending (spec US-04.4 AC-3). */
export type CancelOrderResult =
  | { ok: true; alreadyCancelled: boolean }
  | { ok: false; reason: 'NOT_FOUND' | 'NOT_PENDING' };

/** Store staff register a return (spec 31.4). requestKey makes a resubmission a no-op. */
export interface ReturnLineInput {
  slug: string;
  qty: number;
  condition: ReturnCondition;
  disposition: ReturnDisposition;
}

export interface RegisterReturnInput {
  orderId: string;
  lines: ReturnLineInput[];
  reason: string;
  requestKey: string;
  staffId: string;
}

export type RegisterReturnErrorCode =
  | 'NOT_FOUND'
  | 'INVALID'
  | 'REASON_REQUIRED'
  | 'NOT_RETURNABLE'
  | 'NOT_IN_ORDER'
  | 'QTY_EXCEEDED'
  | 'DISPOSITION_NOT_ALLOWED'
  | 'EMPTY';

export type RegisterReturnResult =
  | { ok: true; alreadyProcessed: boolean; returnId: string }
  | { ok: false; code: RegisterReturnErrorCode; message: string; slug?: string };

/** What the store return screen needs to know about one order line. */
export interface ReturnableLine {
  productId: string;
  slug: string;
  name: string;
  storageType: StorageType;
  bought: number;
  returned: number;
}

export interface ReturnableOrder {
  order: Order;
  customerName: string;
  lines: ReturnableLine[];
  returns: ReturnRecord[];
}

/** Result of the daily pickup-deadline job (spec 31.6). */
export interface PickupDeadlineRun {
  reminded: number;
  overdue: number;
  /** Overdue orders that got a refund record for their ambient items and small items. */
  refunds: number;
}

export type MarkRefundResult = { ok: true; alreadyPaid: boolean } | { ok: false; reason: 'NOT_FOUND' };

/** Spec 31.7 AC-3: moving an order to another pickup slot. */
export type RescheduleResult =
  | { ok: true; alreadyThere: boolean }
  | { ok: false; reason: 'NOT_FOUND' | 'NOT_CHANGEABLE' | 'SLOT_INVALID' | 'SLOT_FULL' };

/** US-12.1: a member places a preorder. */
export interface PlacePreorderInput {
  memberId: string;
  campaignId: string;
  lines: CartLine[];
  pickupOn: string;
  invoice?: InvoiceInput;
  termsVersion?: string;
}

export type PlacePreorderResult =
  | { ok: true; order: Order }
  | { ok: false; code: 'PREORDER_CLOSED' | 'PREORDER_FULL' | 'PICKUP_DATE_INVALID' | 'PRODUCT_UNAVAILABLE' | 'INVALID_INVOICE' | 'EMPTY_CART'; message: string; slug?: string; remaining?: number };

/** US-12.1: an admin creates a preorder campaign. */
export interface SavePreorderInput {
  title: string;
  opensAt: string;
  closesAt: string;
  earlyUntil: string | null;
  pickupFrom: string;
  pickupTo: string;
  items: { slug: string; earlyPrice: number | null; quota: number }[];
  staffId: string;
}

/** Spec 6.3: an admin creates a promotion. */
export interface SavePromotionInput {
  title: string;
  kind: 'spend_off' | 'qty_off' | 'spend_gift';
  threshold: number;
  value: number;
  giftSlug: string | null;
  giftQty: number;
  category: string | null;
  startsAt: string;
  endsAt: string;
  staffId: string;
}

export type SavePromotionResult = { ok: true; id: string } | { ok: false; message: string };

/** Spec 21.2: an admin hands a coupon to every customer, or to one phone number. */
export interface IssueCouponInput {
  code: string;
  title: string;
  kind: 'amount' | 'percent';
  value: number;
  maxDiscount: number | null;
  minSubtotal: number;
  category: string | null;
  endsAt: string;
  phone: string | null;
  staffId: string;
}

export type IssueCouponResult = { ok: true; couponId: string; issued: number } | { ok: false; message: string };

/** 4.1: a delivery the sender took; attempts already counts this one. */
export interface ClaimedDelivery {
  id: string;
  kind: 'ready_for_pickup' | 'pickup_reminder' | 'pickup_overdue' | 'points_expiring' | 'back_in_stock' | 'lot_recall' | 'birthday_gift' | 'referral_reward';
  lineUserId: string | null;
  orderId: string | null;
  orderNumber: string | null;
  /** back_in_stock only. */
  productSlug?: string | null;
  attempts: number;
}

export type RetryDeliveryResult = { ok: true; already: boolean } | { ok: false; reason: 'NOT_FOUND' | 'ALREADY_SENT' };

/** 12.10: an admin saves the record of one product lot; the file is required the first time. */
export interface SaveTraceInput {
  productSlug: string;
  lotNo: string;
  origin: string;
  supplier: string;
  receivedOn: string;
  allergens: string[];
  published: boolean;
  document: { name: string; type: string; bytes: Uint8Array } | null;
  staffId: string;
}

export type SaveTraceResult =
  | { ok: true; id: string }
  | { ok: false; code: 'PRODUCT_NOT_FOUND' | 'LOT_NOT_FOUND' | 'INVALID' | 'DOCUMENT_REQUIRED' | 'UPLOAD_FAILED'; message: string };

/** The certificate of a published record: bytes in demo mode, a short-lived link with Supabase. */
export type TraceDocument = { kind: 'bytes'; name: string; type: string; bytes: Uint8Array } | { kind: 'url'; url: string };

/** US-07.3: a gift box request; requestKey makes a resubmitted form return the same request. */
export interface GiftRequestInput {
  requestKey: string;
  productSlug: string;
  qty: string;
  wantedOn: string;
  contactName: string;
  contactPhone: string;
  note: string;
  memberId: string | null;
}

export type GiftRequestResult =
  | { ok: true; already: boolean; number: string; wantedOn: string; qty: number; subtotal: number }
  | { ok: false; code: 'NOT_AVAILABLE' | 'LABEL_INCOMPLETE' | 'QTY_TOO_LOW' | 'QTY_TOO_HIGH' | 'DATE_INVALID' | 'CONTACT_REQUIRED' | 'INVALID'; message: string; supply?: number };

/** 21.3: the member's id comes from the verified session, never from the form. */
export interface SubmitReviewInput {
  memberId: string;
  orderId: string;
  productId: string;
  rating: number;
  body: string;
}

export type SubmitReviewResult =
  | { ok: true; id: string; created: boolean }
  | { ok: false; code: 'NOT_FOUND' | 'NOT_PICKED_UP' | 'NOT_IN_ORDER' | 'INVALID' | 'TOO_LONG'; message: string };

/** 21.8: staff hide or show a review and set or clear the reply (empty clears it). */
export interface ModerateReviewInput {
  id: string;
  hidden: boolean;
  reason: string;
  reply: string;
  staffId: string;
}

export interface ReviewFilter {
  productId?: string;
  orderId?: string;
  memberId?: string;
  /** Staff, and the author on their own order; shoppers never get hidden ones. */
  includeHidden?: boolean;
  limit?: number;
}

/** 32.1: what the store sees after scanning a redemption ticket. */
export type TicketLookup =
  | { status: 'not_found' }
  | { status: 'ok' | 'already' | 'not_started' | 'expired'; ticket: RedemptionTicket; memberName: string };

/** 32.1: admins hand a ticket to every customer, or to one phone number. */
export interface IssueTicketInput {
  title: string;
  description: string;
  endsAt: string;
  phone?: string;
  staffId: string;
}
export type IssueTicketResult = { ok: true; issued: number } | { ok: false; message: string };
