// Gift boxes for newlyweds (US-07.1–07.3, #31–#33). The database is the source
// of truth (gift_box_settings, gift_requests, submit_gift_request in
// supabase/migrations/20261219130000_gift_boxes.sql); this module mirrors the
// checks for the form preview and the demo data driver. Change both together.
import { isLabelComplete } from '@/lib/products/label';
import type { Product } from '@/types/domain';

/** Requests can be placed up to this many days ahead. */
export const GIFT_MAX_DAYS_AHEAD = 120;

export const GIFT_STATUS_LABEL = { pending: '待會館確認', confirmed: '會館已確認', declined: '無法承接' } as const;

const DAY = 24 * 60 * 60_000;

/** Taipei calendar date "YYYY-MM-DD", `days` from now. */
export function taipeiDate(now: Date, days = 0): string {
  return new Date(now.getTime() + 8 * 60 * 60_000 + days * DAY).toISOString().slice(0, 10);
}

export type GiftProblem =
  | { code: 'NOT_AVAILABLE' | 'LABEL_INCOMPLETE' | 'CONTACT_REQUIRED' | 'INVALID'; message: string }
  | { code: 'QTY_TOO_LOW'; message: string }
  | { code: 'QTY_TOO_HIGH'; message: string; supply: number }
  | { code: 'DATE_INVALID'; message: string };

/** US-07.1 AC-2: only a sellable box with a complete label can be ordered. */
export function giftOrderable(p: Pick<Product, 'isActive' | 'status'> & Parameters<typeof isLabelComplete>[0]): GiftProblem | null {
  if (!p.isActive || p.status !== 'ready') return { code: 'NOT_AVAILABLE', message: '這款禮盒目前不能訂購' };
  if (!isLabelComplete(p)) return { code: 'LABEL_INCOMPLETE', message: '這款禮盒的標示資料還沒補齊，請先洽詢會館' };
  return null;
}

/** US-07.2 AC-2/AC-3: a whole number between the minimum and what the venue can supply. */
export function checkGiftQty(raw: string, minOrderQty: number, supply: number): GiftProblem | null {
  const qty = Number(raw.trim());
  if (!/^\d+$/.test(raw.trim()) || qty < minOrderQty) return { code: 'QTY_TOO_LOW', message: `最少要訂 ${minOrderQty} 盒，請填整數` };
  if (qty > supply) return { code: 'QTY_TOO_HIGH', message: `目前最多能供應 ${supply} 盒，需要更多請直接聯絡會館`, supply };
  return null;
}

/** US-07.3 AC-2: at least the lead days ahead (Taipei), at most 120 days. */
export function checkGiftDate(wantedOn: string, leadDays: number, now: Date): GiftProblem | null {
  const earliest = taipeiDate(now, leadDays);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(wantedOn) || wantedOn < earliest || wantedOn > taipeiDate(now, GIFT_MAX_DAYS_AHEAD)) {
    return { code: 'DATE_INVALID', message: `交貨日期要在 ${earliest} 以後、${GIFT_MAX_DAYS_AHEAD} 天以內` };
  }
  return null;
}

export function checkGiftContact(name: string, phone: string): GiftProblem | null {
  if (!name.trim() || !/^09\d{8}$/.test(phone)) return { code: 'CONTACT_REQUIRED', message: '請填寫聯絡人姓名與手機（09 開頭 10 碼）' };
  return null;
}
