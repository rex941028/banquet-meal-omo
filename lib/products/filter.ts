import type { Product } from '@/types/domain';

export type ProductSort = 'featured' | 'price_asc' | 'price_desc';

export interface ProductFilter {
  category?: string;
  q?: string;
  sort?: ProductSort;
}

/** Filters products by category/keyword and returns a sorted copy without mutating the input. */
export function filterAndSortProducts<T extends Product>(products: readonly T[], filter: ProductFilter): T[] {
  const category = (filter.category ?? '').trim();
  const keyword = (filter.q ?? '').trim().toLowerCase();

  const matched = products.filter((p) => {
    if (category && p.category !== category) return false;
    if (keyword) {
      const haystack = `${p.name} ${p.description} ${p.category} ${p.ingredients.join(' ')}`.toLowerCase();
      if (!haystack.includes(keyword)) return false;
    }
    return true;
  });

  if (filter.sort === 'price_asc') return [...matched].sort((a, b) => a.price - b.price);
  if (filter.sort === 'price_desc') return [...matched].sort((a, b) => b.price - a.price);
  return [...matched];
}
