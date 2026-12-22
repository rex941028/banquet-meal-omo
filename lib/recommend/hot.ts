import 'server-only';
import { unstable_cache } from 'next/cache';
import { loadSource } from '@/lib/analytics/load';
import { hotProductIds } from '@/lib/products/card';

/**
 * US-12.6: ids that get the 「熱銷」 badge. Like co-purchases, computed on the server with the
 * service role (shoppers cannot read other people's orders) and cached for an hour; only ids
 * leave the server. Any failure means no 熱銷 badge, never a broken menu.
 */
const cached = unstable_cache(async (): Promise<string[]> => {
  const src = await loadSource({ asService: true });
  return [...hotProductIds(src.orders, new Date())];
}, ['hot-products-v1'], { revalidate: 3600 });

export async function hotIds(): Promise<Set<string>> {
  try {
    return new Set(await cached());
  } catch {
    return new Set();
  }
}
