// Coupon rules (21.2, 21.15, #41 #42). The database is the source of truth
// (coupons, member_coupons, _coupon_discount and place_order in
// supabase/migrations/20261219100000_coupons.sql); this module mirrors it for the
// wallet page, the checkout preview and the demo data driver. Change both together.
import { taipeiDay } from '@/lib/audit/rules';
import type { Coupon, MemberCoupon } from '@/types/domain';

export interface CouponLine {
  unitPrice: number;
  qty: number;
  category: string;
}

/** Why a coupon cannot be used right now; null when it can. */
export type CouponBlock = 'used' | 'not_started' | 'expired' | 'inactive' | 'min_subtotal' | 'no_eligible_items';

export const COUPON_BLOCK_LABEL: Record<CouponBlock, string> = {
  used: '已使用',
  not_started: '尚未開始',
  expired: '已過期',
  inactive: '已停用',
  min_subtotal: '未達門檻',
  no_eligible_items: '購物車沒有適用商品',
};

/** The amount of the subtotal the coupon applies to (its category, or everything). */
export function eligibleAmount(coupon: Pick<Coupon, 'category'>, lines: CouponLine[]): number {
  return lines.filter((l) => !coupon.category || l.category === coupon.category).reduce((sum, l) => sum + l.unitPrice * l.qty, 0);
}

/** Mirrors _coupon_discount: integer TWD, never above the eligible amount or the cap. */
export function couponDiscount(coupon: Pick<Coupon, 'kind' | 'value' | 'maxDiscount'>, eligible: number): number {
  const raw = coupon.kind === 'amount' ? coupon.value : Math.floor((eligible * coupon.value) / 100);
  return Math.min(eligible, coupon.maxDiscount ?? eligible, raw);
}

/** Validity on its own, without a cart (the wallet page). */
export function couponTimeBlock(mc: Pick<MemberCoupon, 'status' | 'coupon'>, now: Date): CouponBlock | null {
  if (mc.status === 'used') return 'used';
  if (!mc.coupon.isActive) return 'inactive';
  if (now < new Date(mc.coupon.startsAt)) return 'not_started';
  if (now >= new Date(mc.coupon.endsAt)) return 'expired';
  return null;
}

/** Mirrors the checks in place_order, in the same order. */
export function couponBlock(mc: Pick<MemberCoupon, 'status' | 'coupon'>, lines: CouponLine[], now: Date): CouponBlock | null {
  const timeBlock = couponTimeBlock(mc, now);
  if (timeBlock) return timeBlock;
  const subtotal = lines.reduce((sum, l) => sum + l.unitPrice * l.qty, 0);
  if (subtotal < mc.coupon.minSubtotal) return 'min_subtotal';
  if (eligibleAmount(mc.coupon, lines) === 0) return 'no_eligible_items';
  return null;
}

/** The discount a usable coupon gives this cart; 0 when it is blocked. */
export function couponDiscountFor(mc: Pick<MemberCoupon, 'status' | 'coupon'>, lines: CouponLine[], now: Date): number {
  if (couponBlock(mc, lines, now)) return 0;
  return couponDiscount(mc.coupon, eligibleAmount(mc.coupon, lines));
}

type CouponTerms = Pick<Coupon, 'title' | 'kind' | 'value' | 'maxDiscount' | 'minSubtotal' | 'category' | 'endsAt'>;

/** Mirrors issue_coupon: a code names one coupon, so reissuing it needs the same terms (the end date by Taipei day). */
export function couponTermsDiffer(a: CouponTerms, b: CouponTerms): boolean {
  const terms = (c: CouponTerms) => [c.title, c.kind, c.value, c.maxDiscount, c.minSubtotal, c.category, taipeiDay(c.endsAt)];
  const other = terms(b);
  return terms(a).some((v, i) => v !== other[i]);
}

export function couponCodeTaken(coupon: Pick<Coupon, 'code' | 'title'>): string {
  return `代碼 ${coupon.code} 已經用在另一張券「${coupon.title}」，內容和這次填的不同。請換一個代碼；要補發原本的券，請填相同的內容。`;
}

/** "折 NT$100" or "9 折（最多折 NT$300）". */
export function describeCouponValue(coupon: Pick<Coupon, 'kind' | 'value' | 'maxDiscount'>): string {
  if (coupon.kind === 'amount') return `折 NT$${coupon.value.toLocaleString('en-US')}`;
  const rate = (100 - coupon.value) / 10;
  const cap = coupon.maxDiscount ? `（最多折 NT$${coupon.maxDiscount.toLocaleString('en-US')}）` : '';
  return `${Number.isInteger(rate) ? rate : rate.toFixed(1)} 折${cap}`;
}

export function describeCouponTerms(coupon: Pick<Coupon, 'minSubtotal' | 'category'>): string {
  const min = coupon.minSubtotal > 0 ? `消費滿 NT$${coupon.minSubtotal.toLocaleString('en-US')}` : '不限金額';
  return `${min}・${coupon.category ? `限${coupon.category}類商品` : '全館商品適用'}`;
}

export const COUPON_RULES = [
  '每張券限用一次，一筆訂單限用一張。',
  '可以和會員點數一起使用：先折優惠券，點數再折抵，最多折小計的 20%。',
  '訂單取消或 24 小時內未轉帳，優惠券會退回票夾；逾期未取不退回。',
] as const;
