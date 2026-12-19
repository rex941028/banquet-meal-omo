import 'server-only';
import { unstable_cache } from 'next/cache';
import { loadSource } from '@/lib/analytics/load';
import { coPurchase } from '@/lib/analytics/co-purchase';
import type { CoPurchase } from './related';

/**
 * Basket-analysis results for one product, computed on the server so no order data reaches the
 * browser. Uses the shared analytics module (one implementation for this and the back office);
 * reads with the service role because shoppers cannot read other people's orders, and caches the
 * product-id pairs for an hour. Any failure falls back to the menu rules in relatedProducts().
 */
const pairsByProduct = unstable_cache(
  async (): Promise<[string, CoPurchase[]][]> => {
    const src = await loadSource({ asService: true });
    return [...coPurchase(src.orders).entries()].map(([id, list]) => [id, list.map(({ productId, count }) => ({ productId, count }))]);
  },
  ['co-purchase-v1'],
  { revalidate: 3600 },
);

export async function coPurchasesFor(productId: string): Promise<CoPurchase[]> {
  try {
    return new Map(await pairsByProduct()).get(productId) ?? [];
  } catch {
    return [];
  }
}
