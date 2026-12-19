import 'server-only';
import type { CoPurchase } from './related';

/**
 * Basket-analysis results for one product, computed on the server so no order data reaches the browser.
 * Wired to the analytics module (lib/analytics/co-purchase.ts) once it lands; until then the page
 * falls back to the menu rules in relatedProducts().
 */
export async function coPurchasesFor(productId: string): Promise<CoPurchase[]> {
  void productId;
  return [];
}
