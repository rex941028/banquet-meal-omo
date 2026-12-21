// 6.3: the promotion a cart gets, for the cart and checkout pages. Uses the
// same rules as place_order; the server recomputes when the order is placed.
import type { ProductWithStock, Promotion } from '@/types/domain';
import { bestPromotion, nextPromotionHint, type PromoLine, type PromotionHint, type PromotionResult } from './rules';

export function cartPromotion(
  promotions: Promotion[],
  lines: { product: ProductWithStock; qty: number }[],
  products: ProductWithStock[],
  now: Date,
): PromotionResult & { hint: PromotionHint | null } {
  const promoLines: PromoLine[] = lines.map((l) => ({ productId: l.product.id, unitPrice: l.product.price, qty: l.qty, category: l.product.category }));
  const product = (id: string) => products.find((p) => p.id === id);
  const result = bestPromotion(promotions, promoLines, now, {
    stock: (id) => (product(id)?.available ?? 0) - promoLines.filter((l) => l.productId === id).reduce((n, l) => n + l.qty, 0),
    price: (id) => product(id)?.price ?? 0,
    name: (id) => product(id)?.name ?? '',
  });
  return { ...result, hint: nextPromotionHint(promotions, promoLines, now) };
}
