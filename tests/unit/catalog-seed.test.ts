import { existsSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { VERBUM_LOTS, VERBUM_PRODUCTS } from '@/lib/data/catalog-seed';
import { withLegalLabel } from '@/lib/data/legal-label-seed';
import { isLabelComplete } from '@/lib/products/label';
import { PRODUCT_CATEGORIES } from '@/lib/products/categories';

beforeEach(() => resetMemoryStore());

describe('[US-02.2] Verbum food products in the demo catalog', () => {
  it('[US-02.2][AC-1] all 25 products are on sale with a complete food label and nutrition facts', () => {
    expect(VERBUM_PRODUCTS).toHaveLength(25);
    for (const p of VERBUM_PRODUCTS) {
      expect(isLabelComplete(withLegalLabel(p)), p.slug).toBe(true);
      expect(p.status).toBe('ready');
      expect(p.isActive).toBe(true);
      expect(p.nutrition, p.slug).toMatch(/^每 100 公克：熱量 [\d.]+ 大卡/);
      expect(p.nutrition, p.slug).toContain('非本商品檢驗數據');
      expect(p.heating.length, p.slug).toBeGreaterThan(0);
      expect(Number.isInteger(p.price) && p.price > 0, p.slug).toBe(true);
    }
  });

  it('[US-02.2][AC-1] every product has store stock and slugs and ids are unique', () => {
    const ids = new Set(VERBUM_PRODUCTS.map((p) => p.id));
    expect(new Set(VERBUM_PRODUCTS.map((p) => p.slug)).size).toBe(25);
    expect(ids.size).toBe(25);
    for (const p of VERBUM_PRODUCTS) {
      expect(VERBUM_LOTS.some((l) => l.productId === p.id && l.locationId === 'st-hall' && l.qty > 0), p.slug).toBe(true);
    }
    expect(VERBUM_LOTS.every((l) => ids.has(l.productId))).toBe(true);
  });

  it('[US-02.2][AC-1] the product page data carries description, nutrition and stock', async () => {
    const p = await memoryRepo.getProduct('ec-sp-001');
    expect(p).toMatchObject({ name: '雪中送炭・溫補花膠雞湯', price: 880, servings: '約 4 人份', netWeightG: 1200, allergens: ['魚類'] });
    expect(p?.nutrition).toContain('熱量 120.9 大卡');
    expect(p?.available).toBe(50);
  });

  it('[US-02.2][AC-1] the menu has 28 dishes and every one on sale has a photo', async () => {
    const all = await memoryRepo.listProducts({ includeInactive: true });
    // US-12.2 bundles (category 組合) are listed too but are not menu dishes.
    expect(all.filter((p) => p.category !== '組合')).toHaveLength(28);
    const onSale = all.filter((p) => p.isActive);
    for (const p of onSale) {
      expect(p.imageUrl, p.slug).toMatch(/^(\/|https:\/\/)\S+\.(jpg|jpeg|png|webp)(\?\S*)?$/);
      expect(PRODUCT_CATEGORIES, p.slug).toContain(p.category);
    }
  });

  it('[US-02.2][AC-1] every dish photo is a file in this repo, not a link to another project', async () => {
    const seedSql = readFileSync('supabase/seed.sql', 'utf8');
    expect(seedSql).not.toMatch(/https?:\/\/[^'\s]+\.(jpg|jpeg|png|webp)/);
    const all = await memoryRepo.listProducts({ includeInactive: true });
    for (const p of all.filter((p) => p.imageUrl)) {
      expect(p.imageUrl, p.slug).toMatch(/^\//);
      expect(existsSync(`public${p.imageUrl}`), `${p.slug} ${p.imageUrl}`).toBe(true);
    }
  });
});
