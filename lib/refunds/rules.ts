// Refund rules (Consumer Protection Act art. 19-2; docs/policy-research.md).
// The database is the source of truth (_money_share, _sync_return_refund and
// process_pickup_deadlines in supabase/migrations); this module mirrors it for
// the demo data driver and the screens. Change both together.
import type { Product, Refund, StorageType } from '@/types/domain';

/** Days the shop has to send the money back after a return or an overdue order. */
export const REFUND_DAYS = 15;
const DAY_MS = 24 * 60 * 60_000;

/**
 * Share of an amount (paid total, points used or points earned) that belongs to
 * returned goods worth `value`, rounded down. Cumulative values keep partial
 * refunds adding up to the whole amount exactly.
 */
export function moneyShare(amount: number, subtotal: number, value: number): number {
  if (subtotal <= 0) return 0;
  return Math.floor((amount * Math.min(value, subtotal)) / subtotal);
}

export function refundDueAt(from: Date): Date {
  return new Date(from.getTime() + REFUND_DAYS * DAY_MS);
}

/** Overdue frozen food is written off and not refunded; everything else goes back on sale and is refunded. */
export function refundableWhenOverdue(type: StorageType): boolean {
  return type !== 'frozen';
}

export function isRefundLate(refund: Pick<Refund, 'dueAt' | 'refundedAt'>, now: Date): boolean {
  return refund.refundedAt === null && new Date(refund.dueAt).getTime() < now.getTime();
}

/** Shown on the product page and at checkout (Consumer Protection Act art. 18, 19). */
export function withdrawalNotice(type: Product['storageType']): string {
  if (type === 'frozen') {
    return '冷凍食品屬易腐敗商品，依消保法第 19 條合理例外，不適用 7 天鑑賞期；商品有瑕疵仍可退換。逾期未取視同已交付，不退款。';
  }
  const keep = type === 'ambient' ? '未拆封' : '完好';
  return `取貨後 7 天內可退貨（請保持${keep}），15 天內退款。逾期未取時，這項商品會退款。`;
}
