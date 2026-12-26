// Bundles and checkout add-ons (US-12.2). The database is the source of truth
// (bundle_items, addon_offers, product_availability and place_order in
// supabase/migrations/20261219180000_bundles_addons.sql); this module mirrors it
// for the product page, checkout and the demo data driver. Change both together.

export interface BundlePart {
  productId: string;
  qty: number;
}

/** Whole bundles the components allow: the smallest floor(free / qty). */
export function bundleAvailable(parts: BundlePart[], free: (productId: string) => number): number {
  if (parts.length === 0) return 0;
  return Math.min(...parts.map((p) => Math.floor(Math.max(free(p.productId), 0) / p.qty)));
}

/** How an add-on line is charged: up to the limit at the add-on price, the rest at the normal price. */
export function addonSplit(qty: number, offer: { addonPrice: number; maxQty: number }, price: number) {
  const addonUnits = Math.min(Math.max(qty, 0), offer.maxQty);
  return { addonUnits, fullUnits: Math.max(qty, 0) - addonUnits, saving: Math.max(price - offer.addonPrice, 0) * addonUnits };
}

/** The limit is per order, so several lines of one add-on count as one line. */
export function mergeAddonLines(lines: { slug: string; qty: number }[]): { slug: string; qty: number }[] {
  const qty = new Map<string, number>();
  for (const l of lines) if (l.qty > 0) qty.set(l.slug, (qty.get(l.slug) ?? 0) + l.qty);
  return [...qty].map(([slug, n]) => ({ slug, qty: n }));
}

/** An add-on needs a main product: a cart line that is not itself an add-on offer. */
export function hasMainProduct(cartProductIds: string[], addonProductIds: Set<string>): boolean {
  return cartProductIds.some((id) => !addonProductIds.has(id));
}

export const ADDON_RULES = [
  '加購價只在結帳時、搭配主商品一起買才有，每項有每單上限。',
  '超過上限的份數以原價計算；加購品不計入滿額活動與優惠券門檻。',
] as const;
