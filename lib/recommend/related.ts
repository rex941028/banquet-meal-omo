import type { ProductWithStock } from '@/types/domain';
/** Shape returned per product by coPurchase() in lib/analytics/co-purchase.ts (analytics thread). */
export interface CoPurchase {
  productId: string;
  count: number;
}

/** Dishes that round out a meal with the one being viewed (soup with mains, mains with rice, …). */
const GOES_WITH: Record<string, string[]> = {
  冷盤: ['湯品', '主菜', '海鮮'],
  湯品: ['主菜', '主食', '海鮮'],
  主菜: ['主食', '湯品', '海鮮'],
  海鮮: ['主菜', '主食', '湯品'],
  主食: ['主菜', '湯品', '甜點'],
  火鍋: ['冷盤', '主食', '甜點'],
  甜點: ['禮盒', '主菜', '湯品'],
  禮盒: ['甜點', '禮盒'],
};

/** Below this many shared orders a pair is noise, so the page falls back to menu rules. */
export const MIN_CO_ORDERS = 2;

export interface Related {
  product: ProductWithStock;
  /** Why it is shown, in words the customer sees. */
  reason: 'bought_together' | 'goes_with' | 'same_category';
}

/**
 * 「你可能也喜歡」: first what other customers bought with this dish (basket analysis), then dishes
 * from categories that complete the meal, then the same category. Sold-out and hidden dishes are skipped.
 */
export function relatedProducts(target: ProductWithStock, all: ProductWithStock[], co: CoPurchase[] = [], limit = 4): Related[] {
  const pool = all.filter((p) => p.id !== target.id && p.isActive && p.available > 0);
  const byId = new Map(pool.map((p) => [p.id, p]));
  const picked: Related[] = [];
  const seen = new Set<string>();
  const add = (p: ProductWithStock | undefined, reason: Related['reason']) => {
    if (!p || seen.has(p.id) || picked.length >= limit) return;
    seen.add(p.id);
    picked.push({ product: p, reason });
  };
  for (const c of co) if (c.count >= MIN_CO_ORDERS) add(byId.get(c.productId), 'bought_together');
  for (const cat of GOES_WITH[target.category] ?? []) {
    const first = pool.find((p) => p.category === cat && !seen.has(p.id));
    add(first, 'goes_with');
  }
  for (const p of pool) if (p.category === target.category) add(p, 'same_category');
  for (const p of pool) add(p, 'goes_with');
  return picked;
}

export const REASON_LABEL: Record<Related['reason'], string> = {
  bought_together: '常一起買',
  goes_with: '搭配',
  same_category: '同類',
};
