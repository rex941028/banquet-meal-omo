import { describe, expect, it } from 'vitest';
import type { ProductWithStock } from '@/types/domain';
import { relatedProducts } from '@/lib/recommend/related';

const p = (id: string, category: string, available = 10, isActive = true) => ({ id, slug: id, name: id, category, available, isActive }) as unknown as ProductWithStock;
const menu = [p('soup', '湯品'), p('soup2', '湯品'), p('main', '主菜'), p('main2', '主菜'), p('rice', '主食'), p('fish', '海鮮'), p('cake', '甜點'), p('gone', '主菜', 0), p('hidden', '主食', 5, false)];

describe('related products (你可能也喜歡)', () => {
  it('[補充][US-12.4][AC-1] puts dishes that are often bought together first', () => {
    const r = relatedProducts(menu[0]!, menu, [{ productId: 'cake', count: 5 }, { productId: 'rice', count: 3 }]);
    expect(r.slice(0, 2).map((x) => [x.product.id, x.reason])).toEqual([
      ['cake', 'bought_together'],
      ['rice', 'bought_together'],
    ]);
    expect(r).toHaveLength(4);
  });

  it('[補充][US-12.4][AC-3] ignores pairs seen in fewer than 2 orders and falls back to dishes that complete the meal', () => {
    const r = relatedProducts(menu[0]!, menu, [{ productId: 'cake', count: 1 }]);
    expect(r.map((x) => x.product.id)).toEqual(['main', 'rice', 'fish', 'soup2']);
    expect(r.map((x) => x.reason)).toEqual(['goes_with', 'goes_with', 'goes_with', 'same_category']);
  });

  it('[補充][US-12.4][AC-2] never suggests the dish itself, sold-out dishes or dishes off the menu', () => {
    const r = relatedProducts(menu[2]!, menu, [{ productId: 'gone', count: 9 }, { productId: 'hidden', count: 9 }], 10);
    const ids = r.map((x) => x.product.id);
    expect(ids).not.toContain('main');
    expect(ids).not.toContain('gone');
    expect(ids).not.toContain('hidden');
    expect(new Set(ids).size).toBe(ids.length);
  });
});
