import { describe, expect, it } from 'vitest';
import { SEED_PRODUCTS } from '@/lib/data/seed';
import { filterAndSortProducts } from '@/lib/products/filter';

const ACTIVE = SEED_PRODUCTS.filter((p) => p.isActive);

describe('filterAndSortProducts', () => {
  it('returns a shallow copy in original order when no filter or sort is given', () => {
    const out = filterAndSortProducts(ACTIVE, {});
    expect(out).not.toBe(ACTIVE);
    expect(out.map((p) => p.slug)).toEqual(ACTIVE.map((p) => p.slug));
  });

  it('filters by category including desserts', () => {
    const desserts = filterAndSortProducts(ACTIVE, { category: '甜點' });
    expect(desserts.map((p) => p.slug)).toEqual(['gui-yuan-ba-bao-fan']);
  });

  it('searches by name, description, category, and ingredients case-insensitively', () => {
    expect(filterAndSortProducts(ACTIVE, { q: '  明蝦 ' }).map((p) => p.slug)).toEqual(['suan-rong-ming-xia']);
    expect(filterAndSortProducts(ACTIVE, { q: '蛋酥' }).map((p) => p.slug)).toEqual(['hai-xian-xi-lu-rou']);
    expect(filterAndSortProducts(ACTIVE, { q: '東港' }).map((p) => p.slug)).toEqual(['ying-hua-xia-you-fan']);
    expect(filterAndSortProducts(ACTIVE, { q: '甜點' }).map((p) => p.slug)).toEqual(['gui-yuan-ba-bao-fan']);
  });

  it('sorts by price ascending and descending without mutating input', () => {
    const asc = filterAndSortProducts(ACTIVE, { sort: 'price_asc' });
    const desc = filterAndSortProducts(ACTIVE, { sort: 'price_desc' });
    expect(asc[0]?.price).toBeLessThanOrEqual(asc[asc.length - 1]!.price);
    expect(desc[0]?.price).toBeGreaterThanOrEqual(desc[desc.length - 1]!.price);
    expect(asc[0]?.slug).toBe('gui-yuan-ba-bao-fan');
    expect(desc[0]?.slug).toBe('fo-tiao-qiang');
  });

  it('combines category, keyword, and sort together', () => {
    const res = filterAndSortProducts(ACTIVE, { category: '湯品', q: '高湯', sort: 'price_asc' });
    expect(res.map((p) => p.slug)).toEqual(['hai-xian-xi-lu-rou', 'yu-chi-geng', 'wu-gu-ji-tang', 'fo-tiao-qiang']);
  });
});
