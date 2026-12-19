// Cross-domain contracts between package A (transactions & inventory) and
// package B (members & store pickup). Change only with the architect's review.
import type { Order } from './domain';

export interface CartLine {
  slug: string;
  qty: number;
}

export interface CreateOrderInput {
  memberId: string;
  lines: CartLine[];
  usePoints: boolean;
}

export type CreateOrderErrorCode =
  | 'EMPTY_CART'
  | 'OUT_OF_STOCK'
  | 'PRODUCT_UNAVAILABLE'
  | 'POINTS_EXCEEDED';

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
  | { status: 'not_found' };

/** A member cancels their own order while the transfer is pending (spec US-04.4 AC-3). */
export type CancelOrderResult =
  | { ok: true; alreadyCancelled: boolean }
  | { ok: false; reason: 'NOT_FOUND' | 'NOT_PENDING' };
