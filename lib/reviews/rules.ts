// Product reviews (21.3, #87) and moderation (21.8). The database is the source
// of truth (submit_review, moderate_review in
// supabase/migrations/20261219200000_product_reviews.sql); this module mirrors
// the checks for the forms and the demo data driver. Change both together.
import type { OrderStatus, ProductReview } from '@/types/domain';

export const REVIEW_MAX_LENGTH = 300;
export const REPLY_MAX_LENGTH = 300;
export const HIDE_REASON_MAX_LENGTH = 100;

/** Picked up, including orders returned after pickup. */
export const REVIEWABLE_STATUSES: readonly OrderStatus[] = ['picked_up', 'returned'];

export function canReview(status: OrderStatus): boolean {
  return REVIEWABLE_STATUSES.includes(status);
}

export type ReviewErrorCode = 'NOT_FOUND' | 'NOT_PICKED_UP' | 'NOT_IN_ORDER' | 'INVALID' | 'TOO_LONG';

export const REVIEW_ERROR: Record<ReviewErrorCode, string> = {
  NOT_FOUND: '找不到這筆訂單',
  NOT_PICKED_UP: '取貨後才能評價，謝謝你的耐心',
  NOT_IN_ORDER: '只能評價這筆訂單買過的商品',
  INVALID: '請選 1 到 5 顆星',
  TOO_LONG: `評價最多 ${REVIEW_MAX_LENGTH} 字`,
};

/** Checks the rating and text before sending; the database checks again. Returns the trimmed text. */
export function checkReviewInput(rating: unknown, body: unknown): { ok: true; rating: number; body: string } | { ok: false; code: 'INVALID' | 'TOO_LONG' } {
  const r = Number(rating);
  if (!Number.isInteger(r) || r < 1 || r > 5) return { ok: false, code: 'INVALID' };
  const text = typeof body === 'string' ? body.trim() : '';
  if ([...text].length > REVIEW_MAX_LENGTH) return { ok: false, code: 'TOO_LONG' };
  return { ok: true, rating: r, body: text };
}

/** 「陳小美」→「陳**」; a blank name shows 「顧客」. Mirrors _review_author_label. */
export function authorLabel(displayName: string | null | undefined): string {
  const name = (displayName ?? '').trim();
  return name ? `${[...name][0]}**` : '顧客';
}

export interface RatingSummary {
  count: number;
  /** Average to one decimal; null with no reviews. */
  average: number | null;
  /** How many reviews gave 5, 4, 3, 2, 1 stars. */
  byStars: Record<1 | 2 | 3 | 4 | 5, number>;
}

/** AC-1 / AC-3: the average over visible reviews only; hidden ones never count. */
export function summarize(reviews: Pick<ProductReview, 'rating' | 'isHidden'>[]): RatingSummary {
  const shown = reviews.filter((r) => !r.isHidden);
  const byStars = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } as RatingSummary['byStars'];
  for (const r of shown) byStars[r.rating as 1 | 2 | 3 | 4 | 5] += 1;
  const total = shown.reduce((s, r) => s + r.rating, 0);
  return { count: shown.length, average: shown.length ? Math.round((total / shown.length) * 10) / 10 : null, byStars };
}

/** "★★★★☆" for screen text next to the number. */
export function starsText(rating: number): string {
  const full = Math.max(0, Math.min(5, Math.round(rating)));
  return '★'.repeat(full) + '☆'.repeat(5 - full);
}
