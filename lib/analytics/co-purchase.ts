import type { Order } from '@/types/domain';
import { isPaid } from './metrics';

/**
 * Products bought together in the same paid order (market-basket co-occurrence).
 * Shared by the back-office 銷售概況 (補充 US-13.1) and the storefront「你可能也喜歡」:
 * one implementation only. Cancelled, refunded and unpaid orders are ignored. Pure.
 */
export interface CoPurchase {
  productId: string;
  count: number;
}

export function coPurchase(orders: Pick<Order, 'status' | 'items'>[]): Map<string, CoPurchase[]> {
  const counts = new Map<string, Map<string, number>>();
  for (const o of orders) {
    if (!isPaid(o) || o.status === 'refunded') continue;
    const ids = [...new Set(o.items.map((i) => i.productId))];
    for (const a of ids) {
      for (const b of ids) {
        if (a === b) continue;
        const row = counts.get(a) ?? new Map<string, number>();
        row.set(b, (row.get(b) ?? 0) + 1);
        counts.set(a, row);
      }
    }
  }
  const out = new Map<string, CoPurchase[]>();
  for (const [a, row] of counts) {
    out.set(
      a,
      [...row.entries()].map(([productId, count]) => ({ productId, count })).sort((x, y) => y.count - x.count || x.productId.localeCompare(y.productId)),
    );
  }
  return out;
}

export interface ProductPair {
  a: string;
  b: string;
  count: number;
}

/** The n pairs bought together most often; each unordered pair appears once. */
export function topPairs(map: Map<string, CoPurchase[]>, n = 10): ProductPair[] {
  const pairs: ProductPair[] = [];
  for (const [a, list] of map) for (const { productId: b, count } of list) if (a < b) pairs.push({ a, b, count });
  return pairs.sort((x, y) => y.count - x.count || x.a.localeCompare(y.a) || x.b.localeCompare(y.b)).slice(0, n);
}
