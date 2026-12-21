// Pricing rules. The server is the source of truth (see place_order in
// supabase/migrations); this module mirrors it so the UI can preview totals
// and the demo data driver can compute them. All values are integer TWD.
// Orders are picked up at the venue store, so there is no shipping fee.

/** Provisional rules from the architecture doc's open questions — confirm with the venue. */
export const PRICING_RULES = {
  /** Points can cover at most this percentage of the subtotal. */
  pointsCapPercent: 20,
  /** One point is earned per this many TWD paid. */
  twdPerPoint: 100,
  /** Each credit expires this many months after it was earned (spending is FIFO by expiry). */
  pointsValidMonths: 12,
  /** Points returned after a cancellation or return stay valid at least this long. */
  refundedPointsMinDays: 30,
  /** Members are reminded once per credit this many days before it expires. */
  pointsReminderDays: 30,
} as const;

/** Stock stays reserved this long while the bank transfer is pending (spec 31.2). */
export const PAYMENT_HOLD_MINUTES = 60 * 24;

export interface QuoteLine {
  unitPrice: number;
  qty: number;
}

export interface QuoteInput {
  lines: QuoteLine[];
  pointsBalance: number;
  usePoints: boolean;
  /** Spec 6.3: promotion discount, applied first. */
  promotionDiscount?: number;
  /** US-12.2: what add-on prices save, taken off with the promotion. */
  addonDiscount?: number;
  /** Spec 21.15: coupon discount, applied after the promotion and before points. */
  discount?: number;
}

export interface Quote {
  subtotal: number;
  promotionDiscount: number;
  addonDiscount: number;
  discount: number;
  pointsMax: number;
  pointsUsed: number;
  total: number;
  pointsEarned: number;
}

function assertInt(name: string, value: number): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${name} must be a non-negative integer, got ${value}`);
  }
}

export function pointsEarnedFor(total: number): number {
  return Math.floor(total / PRICING_RULES.twdPerPoint);
}

export function computeQuote(input: QuoteInput): Quote {
  assertInt('pointsBalance', input.pointsBalance);
  for (const line of input.lines) {
    assertInt('unitPrice', line.unitPrice);
    assertInt('qty', line.qty);
  }

  const subtotal = input.lines.reduce((sum, l) => sum + l.unitPrice * l.qty, 0);
  const promotionDiscount = Math.min(input.promotionDiscount ?? 0, subtotal);
  assertInt('promotionDiscount', promotionDiscount);
  const addonDiscount = Math.min(input.addonDiscount ?? 0, subtotal - promotionDiscount);
  assertInt('addonDiscount', addonDiscount);
  const afterPromotion = subtotal - promotionDiscount - addonDiscount;
  const discount = Math.min(input.discount ?? 0, afterPromotion);
  assertInt('discount', discount);
  // Integer math only: 20% of the subtotal after the promotion, and never more than what the coupon left.
  const pointsMax = Math.min(input.pointsBalance, Math.floor((afterPromotion * PRICING_RULES.pointsCapPercent) / 100), afterPromotion - discount);
  const pointsUsed = input.usePoints ? pointsMax : 0;
  const total = afterPromotion - discount - pointsUsed;

  return { subtotal, promotionDiscount, addonDiscount, discount, pointsMax, pointsUsed, total, pointsEarned: pointsEarnedFor(total) };
}
