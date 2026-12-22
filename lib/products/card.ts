// US-12.6 (#147): what a menu card shows. Pure, so the storefront and the tests share one rule.
import type { Order, ProductWithStock } from '@/types/domain';
import { isPaid } from '@/lib/analytics/metrics';

/** Stock at or below this shows 「只剩 N 份」. */
export const LOW_STOCK = 3;
/** How many best sellers get 「熱銷」, counted over the last HOT_DAYS days. */
export const HOT_COUNT = 3;
export const HOT_DAYS = 30;

/** 「金玉滿盤・蒜蒸蝦」→ tagline 金玉滿盤, dish 蒜蒸蝦. A name without 「・」 has no tagline. */
export function splitName(name: string): { tagline: string | null; dish: string } {
  const i = name.indexOf('・');
  if (i <= 0 || i === name.length - 1) return { tagline: null, dish: name };
  return { tagline: name.slice(0, i).trim(), dish: name.slice(i + 1).trim() };
}

export type CardBadge = { text: string; tone: 'soldout' | 'low' | 'preorder' | 'hot' };

/**
 * At most one corner badge, most urgent first: 已售完 → 只剩 N 份 → 年菜預購 → 熱銷.
 * A product on preorder is still 年菜預購 when shelf stock is gone, because it can still be ordered.
 */
export function cardBadge(p: Pick<ProductWithStock, 'id' | 'available' | 'preorder'>, hot: ReadonlySet<string>): CardBadge | null {
  const preorderOpen = Boolean(p.preorder && p.preorder.remaining > 0);
  if (p.available <= 0 && !preorderOpen) return { text: '已售完', tone: 'soldout' };
  if (p.available > 0 && p.available <= LOW_STOCK) return { text: `只剩 ${p.available} 份`, tone: 'low' };
  if (p.preorder) return { text: '年菜預購', tone: 'preorder' };
  if (hot.has(p.id)) return { text: '熱銷', tone: 'hot' };
  return null;
}

/** Why the add button is off, for screen readers; null when it can be pressed. */
export function addBlockedReason(p: Pick<ProductWithStock, 'name' | 'available'>): string | null {
  return p.available <= 0 ? `${p.name} 已售完，暫時不能加入購物車` : null;
}

/** Top sellers by portions in paid orders (refunded and returned left out) placed in the last HOT_DAYS days. Ties keep the lower id. */
export function hotProductIds(orders: Pick<Order, 'status' | 'items' | 'createdAt'>[], now: Date, n = HOT_COUNT): Set<string> {
  const since = now.getTime() - HOT_DAYS * 86_400_000;
  const qty = new Map<string, number>();
  for (const o of orders) {
    if (!isPaid(o) || o.status === 'refunded' || o.status === 'returned' || new Date(o.createdAt).getTime() < since) continue;
    for (const it of o.items) qty.set(it.productId, (qty.get(it.productId) ?? 0) + it.qty);
  }
  return new Set(
    [...qty.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, n)
      .map(([id]) => id),
  );
}
