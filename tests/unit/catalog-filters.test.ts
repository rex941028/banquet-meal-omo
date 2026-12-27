import { describe, expect, it } from 'vitest';
import { SEED_PRODUCTS } from '@/lib/data/seed';
import { activeFilterCount, allergenOptions, applyCatalog, catalogUrl, EMPTY_STATE, parseCatalogState } from '@/lib/products/catalog';

const base = { description: '', ingredients: [] as string[], dietType: 'meat' as const, storageType: 'frozen' as const, allergens: ['無'], available: 5 };
const menu = [
  { ...base, name: '佛光普照・頂級佛跳牆', category: '湯品', price: 2880, allergens: ['甲殼類', '魚類'], ingredients: ['干貝', '鮑魚'] },
  { ...base, name: '雪中送炭・溫補花膠雞湯', category: '湯品', price: 980, available: 0 },
  { ...base, name: '素食羅漢齋', category: '主菜', price: 480, dietType: 'vegan' as const, description: '香菇、腐竹與干貝風味的素料' },
  { ...base, name: '珠圓玉潤・招牌油飯', category: '主食', price: 380, allergens: ['大豆', '小麥'] },
  { ...base, name: '囍字手工喜餅禮盒', category: '甜點', price: 680, storageType: 'ambient' as const, dietType: 'lacto_ovo' as const, allergens: ['小麥', '蛋'] },
];
const names = (s: Partial<typeof EMPTY_STATE>) => applyCatalog(menu, { ...EMPTY_STATE, ...s }).results.map((p) => p.name);

describe('[補充][US-08.3] advanced search, filters and sort', () => {
  it('[補充][US-08.3][AC-1] the wider scope also searches the description and ingredients', () => {
    expect(names({ q: '干貝' })).toEqual([]);
    expect(names({ q: '干貝', scope: 'all' })).toEqual(['佛光普照・頂級佛跳牆', '素食羅漢齋']);
  });

  it('[補充][US-08.3][AC-2] price range, in stock, vegetarian, storage and allergens combine', () => {
    expect(names({ min: 400, max: 1000 })).toEqual(['雪中送炭・溫補花膠雞湯', '素食羅漢齋', '囍字手工喜餅禮盒']);
    expect(names({ min: 400, max: 1000, inStock: true })).toEqual(['素食羅漢齋', '囍字手工喜餅禮盒']);
    expect(names({ veg: true })).toEqual(['素食羅漢齋', '囍字手工喜餅禮盒']);
    expect(names({ storage: 'ambient' })).toEqual(['囍字手工喜餅禮盒']);
    expect(names({ avoid: ['小麥', '魚類'] })).toEqual(['雪中送炭・溫補花膠雞湯', '素食羅漢齋']);
    // The category is applied on top, and the counts per category follow the filters.
    const r = applyCatalog(menu, { ...EMPTY_STATE, veg: true, cat: '甜點' });
    expect(r.results.map((p) => p.name)).toEqual(['囍字手工喜餅禮盒']);
    expect(r.matchesAnyCategory).toBe(2);
    expect(r.categories).toEqual([
      { name: '湯品', count: 0 },
      { name: '主菜', count: 1 },
      { name: '主食', count: 0 },
      { name: '甜點', count: 1 },
    ]);
  });

  it('[補充][US-08.3][AC-3] four sort orders; ties keep the menu order', () => {
    expect(names({ sort: 'price_asc' })).toEqual(['珠圓玉潤・招牌油飯', '素食羅漢齋', '囍字手工喜餅禮盒', '雪中送炭・溫補花膠雞湯', '佛光普照・頂級佛跳牆']);
    expect(names({ sort: 'price_desc' })[0]).toBe('佛光普照・頂級佛跳牆');
    expect(names({ sort: 'stock' }).at(-1)).toBe('雪中送炭・溫補花膠雞湯');
    expect(names({ sort: 'default' })).toEqual(menu.map((p) => p.name));
  });

  it('[補充][US-08.3][AC-2] an allergen written two ways on the labels is one option, and avoiding it leaves out both', () => {
    const real = SEED_PRODUCTS.map((p) => ({ ...p, available: 5 }));
    for (const [legal, other] of [['含麩質之穀物', '小麥'], ['牛奶及乳製品', '乳製品']] as const) {
      const labelled = (name: string) => real.filter((p) => p.allergens.includes(name)).length;
      expect(labelled(legal) * labelled(other)).toBeGreaterThan(0);
      expect(allergenOptions(real)).toContain(legal);
      expect(allergenOptions(real)).not.toContain(other);
      // An old link with the other name keeps working.
      for (const asked of [legal, other]) {
        const s = parseCatalogState({ avoid: asked }, real);
        expect(s.avoid).toEqual([legal]);
        const left = applyCatalog(real, s).results;
        expect(left.filter((p) => p.allergens.includes(legal) || p.allergens.includes(other))).toEqual([]);
        expect(left).toHaveLength(real.length - labelled(legal) - labelled(other));
      }
    }
  });

  it('[補充][US-08.3][AC-4] the URL keeps every condition; bad values are dropped and a reversed range is swapped', () => {
    const s = parseCatalogState({ q: ' 干貝 ', scope: 'all', min: '1000', max: '300', stock: '1', veg: '1', storage: 'ambient', avoid: ['小麥', '蛋', '花生'], sort: 'price_desc', cat: '甜點' }, menu);
    expect(s).toMatchObject({ q: '干貝', scope: 'all', min: 300, max: 1000, inStock: true, veg: true, storage: 'ambient', avoid: ['小麥', '蛋'], sort: 'price_desc', cat: '甜點' });
    expect(catalogUrl(s)).toBe(
      '/products?q=%E5%B9%B2%E8%B2%9D&cat=%E7%94%9C%E9%BB%9E&scope=all&min=300&max=1000&stock=1&veg=1&storage=ambient&avoid=%E5%B0%8F%E9%BA%A5&avoid=%E8%9B%8B&sort=price_desc',
    );
    expect(parseCatalogState({ min: '-5', max: 'abc', sort: 'cheap', storage: 'cold', cat: '不存在' }, menu)).toEqual(EMPTY_STATE);
    // Names every JavaScript object has are not sort orders or storage types either.
    for (const name of ['__proto__', 'constructor', 'toString']) {
      const odd = parseCatalogState({ sort: name, storage: name }, menu);
      expect(odd).toEqual(EMPTY_STATE);
      expect(applyCatalog(menu, odd).results).toHaveLength(menu.length);
    }
    expect(catalogUrl(EMPTY_STATE)).toBe('/products');
    // The wider scope means nothing without search text, so it is not kept.
    expect(catalogUrl({ ...EMPTY_STATE, scope: 'all' })).toBe('/products');
    expect(activeFilterCount(s)).toBe(7);
    expect(allergenOptions(menu)).not.toContain('無');
  });
});
