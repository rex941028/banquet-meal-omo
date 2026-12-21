import { z } from 'zod';
import type { CartLine } from '@/types/contracts';
import type { OrderItem, ProductWithStock } from '@/types/domain';

/** Why a line of the old order did not go back into the cart in full (US-12.5 AC-2). */
export type ReorderSkipReason = 'inactive' | 'sold_out' | 'reduced';

export interface ReorderSkip {
  slug: string;
  reason: ReorderSkipReason;
  /** Units the old order had. */
  wanted: number;
  /** Units that did go into the cart (0 unless reason is 'reduced'). */
  added: number;
}

export interface ReorderPlan {
  /** The whole cart after the reorder: what was there before plus what was added. */
  cart: CartLine[];
  /** Units added to the cart, by slug. */
  added: { slug: string; qty: number }[];
  skipped: ReorderSkip[];
  /** Old items whose product the shopper can no longer see (taken off sale); shown by name. */
  missing: { name: string; wanted: number }[];
}

/** Cookie that carries the reorder notice to the cart page (path /cart, 2 minutes). */
export const REORDER_COOKIE = 'reorder_notice';

/** A cart line holds at most this many units (lib/cart/cookie.ts). */
const MAX_LINE_QTY = 99;

/**
 * US-12.5: put an old order's items back into the cart. Each product goes in at
 * its old quantity, capped by what can be sold now (counting what is already in
 * the cart). Gifts are not order items, so they never come back; add-on lines
 * come back at the normal price and checkout offers the add-on price again.
 */
export function planReorder(items: OrderItem[], products: ProductWithStock[], cart: CartLine[]): ReorderPlan {
  const byId = new Map(products.map((p) => [p.id, p]));
  // The same product can appear on two lines of an old order; ask for the total once.
  const wanted = new Map<string, number>();
  const order: string[] = [];
  const missing: ReorderPlan['missing'] = [];
  for (const item of items) {
    const product = byId.get(item.productId);
    if (!product) {
      const seen = missing.find((m) => m.name === item.name);
      if (seen) seen.wanted += item.qty;
      else missing.push({ name: item.name, wanted: item.qty });
      continue;
    }
    if (!wanted.has(product.slug)) order.push(product.slug);
    wanted.set(product.slug, (wanted.get(product.slug) ?? 0) + item.qty);
  }

  const next = cart.map((l) => ({ ...l }));
  const added: ReorderPlan['added'] = [];
  const skipped: ReorderSkip[] = [];
  const bySlug = new Map(products.map((p) => [p.slug, p]));
  for (const slug of order) {
    const product = bySlug.get(slug)!;
    const qty = wanted.get(slug)!;
    if (!product.isActive || product.status !== 'ready') {
      skipped.push({ slug, reason: 'inactive', wanted: qty, added: 0 });
      continue;
    }
    const line = next.find((l) => l.slug === slug);
    const inCart = line?.qty ?? 0;
    const room = Math.max(0, Math.min(product.available, MAX_LINE_QTY) - inCart);
    const take = Math.min(qty, room);
    if (take === 0) {
      skipped.push({ slug, reason: 'sold_out', wanted: qty, added: 0 });
      continue;
    }
    if (line) line.qty += take;
    else next.push({ slug, qty: take });
    added.push({ slug, qty: take });
    if (take < qty) skipped.push({ slug, reason: 'reduced', wanted: qty, added: take });
  }
  return { cart: next, added, skipped, missing };
}

export interface ReorderNotice {
  addedUnits: number;
  skipped: { name: string; text: string }[];
}

/** What the cart page shows after a reorder: names, not slugs, because a product taken off sale is no longer listed. */
export function reorderNotice(plan: ReorderPlan, products: Pick<ProductWithStock, 'slug' | 'name'>[]): ReorderNotice {
  const names = new Map(products.map((p) => [p.slug, p.name]));
  return {
    addedUnits: plan.added.reduce((s, a) => s + a.qty, 0),
    skipped: [
      ...plan.skipped.map((s) => ({ name: names.get(s.slug) ?? s.slug, text: skipText(s.reason, s.wanted, s.added) })),
      ...plan.missing.map((m) => ({ name: m.name, text: skipText('inactive', m.wanted, 0) })),
    ],
  };
}

const noticeSchema = z.object({
  addedUnits: z.number().int().min(0).max(9999),
  skipped: z.array(z.object({ name: z.string().max(60), text: z.string().max(60) })).max(30),
});

/** The notice rides in a short-lived cookie from the action to the cart page; anything malformed is dropped. */
export function parseReorderNotice(raw: string | undefined): ReorderNotice | null {
  if (!raw) return null;
  try {
    const parsed = noticeSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function skipText(reason: ReorderSkipReason, wanted: number, added: number): string {
  switch (reason) {
    case 'inactive':
      return `已下架，沒有加入（原本 ${wanted} 份）`;
    case 'sold_out':
      return `目前售完，沒有加入（原本 ${wanted} 份）`;
    case 'reduced':
      return `庫存不足，只加入 ${added} 份（原本 ${wanted} 份）`;
  }
}
