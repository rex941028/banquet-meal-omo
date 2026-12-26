// 6.3: the promotion a cart gets, for the cart and checkout pages. Uses the
// same rules as place_order; the server recomputes when the order is placed.
import type { ProductWithStock, Promotion } from '@/types/domain';
import { bestPromotion, nextPromotionHint, type PromoLine, type PromotionHint, type PromotionResult } from './rules';

/** What this needs of a product in the cart, and of a product that can be a gift. */
export type PromoProduct = Pick<ProductWithStock, 'id' | 'price' | 'category' | 'bundleItems'>;
export type GiftProduct = Pick<ProductWithStock, 'id' | 'name' | 'price' | 'available'>;

/** Units of each product the order takes (v_need in place_order): bundles as their components, plus add-ons. */
function unitsNeeded(lines: { product: PromoProduct; qty: number }[], addons: { productId: string; qty: number }[]): Map<string, number> {
  const need = new Map<string, number>();
  const add = (id: string, qty: number) => need.set(id, (need.get(id) ?? 0) + qty);
  for (const { product, qty } of lines) {
    if (product.bundleItems?.length) for (const b of product.bundleItems) add(b.productId, b.qty * qty);
    else add(product.id, qty);
  }
  for (const a of addons) add(a.productId, a.qty);
  return need;
}

export function cartPromotion(
  promotions: Promotion[],
  lines: { product: PromoProduct; qty: number }[],
  products: GiftProduct[],
  now: Date,
  addons: { productId: string; qty: number }[] = [],
): PromotionResult & { hint: PromotionHint | null } {
  const promoLines: PromoLine[] = lines.map((l) => ({ productId: l.product.id, unitPrice: l.product.price, qty: l.qty, category: l.product.category }));
  const product = (id: string) => products.find((p) => p.id === id);
  const need = unitsNeeded(lines, addons);
  const result = bestPromotion(promotions, promoLines, now, {
    stock: (id) => (product(id)?.available ?? 0) - (need.get(id) ?? 0),
    price: (id) => product(id)?.price ?? 0,
    name: (id) => product(id)?.name ?? '',
  });
  return { ...result, hint: nextPromotionHint(promotions, promoLines, now) };
}
