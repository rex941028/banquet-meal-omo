// Automatic cart promotions (6.3): spend X get NT$Y off, buy N items get NT$Y
// off, or spend X get a free gift. The database is the source of truth
// (promotions, _best_promotion and place_order in
// supabase/migrations/20261219340000_gift_stock_and_addon_limit.sql); this module mirrors it for
// the cart hint, the checkout preview and the demo data driver. Change both together.
//
// Order of discounts: promotion first, then the coupon, then points. Points
// cover at most 20% of the subtotal after the promotion.
import type { Promotion } from '@/types/domain';

export interface PromoLine {
  productId: string;
  unitPrice: number;
  qty: number;
  category: string;
}

export const PROMOTION_KIND_LABEL: Record<Promotion['kind'], string> = {
  spend_off: '滿額折',
  qty_off: '滿件折',
  spend_gift: '滿額贈',
};

export function promotionActive(p: Pick<Promotion, 'isActive' | 'startsAt' | 'endsAt'>, now: Date): boolean {
  return p.isActive && now >= new Date(p.startsAt) && now < new Date(p.endsAt);
}

/** What the promotion counts: the amount for spend kinds, the number of items for qty_off. */
export function promoProgress(p: Pick<Promotion, 'kind' | 'category'>, lines: PromoLine[]): number {
  const eligible = lines.filter((l) => !p.category || l.category === p.category);
  return p.kind === 'qty_off' ? eligible.reduce((s, l) => s + l.qty, 0) : eligible.reduce((s, l) => s + l.unitPrice * l.qty, 0);
}

function eligibleAmount(p: Pick<Promotion, 'category'>, lines: PromoLine[]): number {
  return lines.filter((l) => !p.category || l.category === p.category).reduce((s, l) => s + l.unitPrice * l.qty, 0);
}

export interface PromotionPick {
  promotion: Promotion;
  /** Integer TWD taken off the subtotal; 0 for a gift. */
  discount: number;
  /** spend_gift only. */
  gift: { productId: string; name: string; qty: number } | null;
}

export interface PromotionResult {
  applied: PromotionPick | null;
  /** A gift promotion the cart reached whose gift is out of stock (AC-3): not given. */
  giftShort: Promotion | null;
}

/**
 * Mirrors _best_promotion: of the active promotions the cart reaches, the one
 * worth most to the customer (a gift is worth its price). Ties go to a
 * discount over a gift, then the promotion ending first.
 * `gift.stock(productId)` is what is sellable of the gift after everything this order takes.
 */
export function bestPromotion(
  promotions: Promotion[],
  lines: PromoLine[],
  now: Date,
  gift: { stock: (productId: string) => number; price: (productId: string) => number; name: (productId: string) => string },
): PromotionResult {
  let applied: (PromotionPick & { worth: number }) | null = null;
  let giftShort: Promotion | null = null;
  const order = [...promotions].sort((a, b) => a.endsAt.localeCompare(b.endsAt) || a.id.localeCompare(b.id));
  for (const p of order) {
    if (!promotionActive(p, now) || promoProgress(p, lines) < p.threshold) continue;
    let pick: PromotionPick & { worth: number };
    if (p.kind === 'spend_gift') {
      const productId = p.giftProductId!;
      if (gift.stock(productId) < p.giftQty) {
        giftShort ??= p;
        continue;
      }
      pick = { promotion: p, discount: 0, gift: { productId, name: gift.name(productId), qty: p.giftQty }, worth: gift.price(productId) * p.giftQty };
    } else {
      const discount = Math.min(p.value, eligibleAmount(p, lines));
      pick = { promotion: p, discount, gift: null, worth: discount };
    }
    if (!applied || pick.worth > applied.worth || (pick.worth === applied.worth && applied.gift && !pick.gift)) applied = pick;
  }
  if (!applied) return { applied: null, giftShort };
  const { worth: _worth, ...rest } = applied;
  void _worth;
  return { applied: rest, giftShort };
}

export interface PromotionHint {
  promotion: Promotion;
  /** TWD or items still missing. */
  missing: number;
}

/** The active promotion the cart is closest to reaching, for "再買 NT$X 可享…". */
export function nextPromotionHint(promotions: Promotion[], lines: PromoLine[], now: Date): PromotionHint | null {
  let best: PromotionHint | null = null;
  for (const p of promotions) {
    if (!promotionActive(p, now)) continue;
    const missing = p.threshold - promoProgress(p, lines);
    if (missing <= 0) continue;
    // Compare amounts with amounts; an item counts as NT$500 so the hints stay comparable.
    const weight = (h: PromotionHint) => (h.promotion.kind === 'qty_off' ? h.missing * 500 : h.missing);
    const hint = { promotion: p, missing };
    if (!best || weight(hint) < weight(best)) best = hint;
  }
  return best;
}

export function describePromotion(p: Pick<Promotion, 'kind' | 'threshold' | 'value' | 'category' | 'giftQty'> & { giftName?: string | null }): string {
  const scope = p.category ? `${p.category}類` : '全館';
  const money = (n: number) => `NT$${n.toLocaleString('en-US')}`;
  if (p.kind === 'qty_off') return `${scope}任選 ${p.threshold} 件折 ${money(p.value)}`;
  if (p.kind === 'spend_off') return `${scope}滿 ${money(p.threshold)} 折 ${money(p.value)}`;
  return `${scope}滿 ${money(p.threshold)} 送${p.giftName ?? '贈品'}${p.giftQty > 1 ? ` ${p.giftQty} 份` : ''}`;
}

export function describeHint(h: PromotionHint): string {
  const more = h.promotion.kind === 'qty_off' ? `再 ${h.missing} 件` : `再買 NT$${h.missing.toLocaleString('en-US')} `;
  return `${more}可享「${h.promotion.title}」`;
}

export const PROMOTION_RULES = [
  '結帳時自動套用，不用輸入代碼；同時符合多個活動時只套用最划算的一個。',
  '先折活動，再折優惠券，點數最多折活動後小計的 20%。',
  '贈品送完就不附贈，結帳頁會先告訴你。',
] as const;
