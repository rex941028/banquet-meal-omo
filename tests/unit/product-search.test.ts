import { describe, expect, it } from 'vitest';
import { catalogHref, filterCatalog, matchesQuery, normalizeQuery } from '@/lib/products/search';

const menu = [
  { name: '佛光普照・頂級佛跳牆', category: '湯品' },
  { name: '雪中送炭・溫補花膠雞湯', category: '湯品' },
  { name: '黑蒜暖身・黑蒜頭燉跑山雞湯', category: '湯品' },
  { name: '步步高升・筍乾中封肉', category: '主菜' },
  { name: '珠圓玉潤・招牌油飯', category: '主食' },
];

describe('[補充][US-08.1] dish-name search', () => {
  it('[補充][US-08.1][AC-1] finds dishes by part of the name or the whole name', () => {
    expect(filterCatalog(menu, '佛跳', undefined).results.map((p) => p.name)).toEqual(['佛光普照・頂級佛跳牆']);
    expect(filterCatalog(menu, '佛光普照・頂級佛跳牆', undefined).results).toHaveLength(1);
    // The 「・」 and spaces do not count, and every word must match.
    expect(matchesQuery('佛光普照・頂級佛跳牆', '普照頂級')).toBe(true);
    expect(filterCatalog(menu, '雞湯 黑蒜', undefined).results.map((p) => p.name)).toEqual(['黑蒜暖身・黑蒜頭燉跑山雞湯']);
  });

  it('[補充][US-08.1][AC-2] trims spaces; blank text shows the whole menu', () => {
    expect(normalizeQuery('  佛跳  ')).toBe('佛跳');
    expect(normalizeQuery('   ')).toBe('');
    expect(normalizeQuery(undefined)).toBe('');
    expect(normalizeQuery(['油飯', 'x'])).toBe('油飯');
    expect(normalizeQuery('ｘｏ  醬')).toBe('xo 醬');
    expect(normalizeQuery('魚'.repeat(80))).toHaveLength(30);
    expect(filterCatalog(menu, normalizeQuery('  '), undefined).results).toHaveLength(menu.length);
  });

  it('[補充][US-08.1][AC-3] no match gives an empty result', () => {
    const r = filterCatalog(menu, '牛排', undefined);
    expect(r.results).toEqual([]);
    expect(r.matchesAnyCategory).toBe(0);
  });
});

describe('[補充][US-08.2] categories on search results', () => {
  it('[補充][US-08.2][AC-1] applies the dish name and the category together and counts matches per category', () => {
    const r = filterCatalog(menu, '湯', '湯品');
    expect(r.results.map((p) => p.name)).toEqual(['雪中送炭・溫補花膠雞湯', '黑蒜暖身・黑蒜頭燉跑山雞湯']);
    expect(r.categories).toEqual([
      { name: '湯品', count: 2 },
      { name: '主菜', count: 0 },
      { name: '主食', count: 0 },
    ]);
  });

  it('[補充][US-08.2][AC-2] a category with no match is empty while other categories still match; an unknown category is ignored', () => {
    const r = filterCatalog(menu, '雞湯', '主食');
    expect(r.results).toEqual([]);
    expect(r.matchesAnyCategory).toBe(2);
    expect(filterCatalog(menu, '', '不存在').category).toBeNull();
    expect(filterCatalog(menu, '', '不存在').results).toHaveLength(menu.length);
  });

  it('[補充][US-08.2][AC-3] the URL holds the whole state and clearing drops only that part', () => {
    expect(catalogHref('佛跳', '湯品')).toBe('/products?q=%E4%BD%9B%E8%B7%B3&cat=%E6%B9%AF%E5%93%81');
    expect(catalogHref('', '湯品')).toBe('/products?cat=%E6%B9%AF%E5%93%81');
    expect(catalogHref('佛跳', null)).toBe('/products?q=%E4%BD%9B%E8%B7%B3');
    expect(catalogHref('', null)).toBe('/products');
  });
});
