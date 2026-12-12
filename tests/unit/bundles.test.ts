import { describe, expect, it } from 'vitest';
import { BANQUET_BUNDLES, resolveBundles } from '@/lib/products/bundles';
import { SEED_PRODUCTS } from '@/lib/data/seed';
import type { ProductWithStock } from '@/types/domain';

function makeCatalog(): ProductWithStock[] {
  return SEED_PRODUCTS
    .filter((p) => p.isActive)
    .map((p) => ({ ...p, available: 5, availableByLocation: { 'wh-main': 5 } }));
}

describe('resolveBundles', () => {
  it('resolves both curated banquet bundles with accurate sum price and free-shipping flag', () => {
    const bundles = resolveBundles(makeCatalog());
    expect(bundles).toHaveLength(BANQUET_BUNDLES.length);
    const first = bundles[0]!;
    expect(first.id).toBe('family-four');
    expect(first.items).toHaveLength(4);
    expect(first.totalPrice).toBe(1280 + 880 + 520 + 680);
    expect(first.qualifiesFreeShipping).toBe(true);
    expect(first.available).toBe(true);
    expect(first.soldOutCount).toBe(0);
  });

  it('marks bundle partial/unavailable when dishes are out of stock', () => {
    const catalog = makeCatalog().map((p) =>
      p.slug === 'dong-po-rou' ? { ...p, available: 0 } : p,
    );
    const bundles = resolveBundles(catalog);
    const four = bundles.find((b) => b.id === 'family-four')!;
    expect(four.soldOutCount).toBe(1);
    expect(four.available).toBe(true);

    const allZero = makeCatalog().map((p) => ({ ...p, available: 0 }));
    const emptyBundles = resolveBundles(allZero);
    expect(emptyBundles.every((b) => b.available === false)).toBe(true);
  });
});
