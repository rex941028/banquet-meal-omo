// Menu search, filters and sort (US-08.1 #10, US-08.2 #34, and the advanced
// search / filter / sort the team asked for on 12-21). Everything lives in the
// URL so a reload or a shared link shows the same list.
import type { ProductWithStock, StorageType } from '@/types/domain';
import { matchesQuery, normalizeQuery } from './search';

export type SortKey = 'default' | 'price_asc' | 'price_desc' | 'stock';
export const SORT_LABEL: Record<SortKey, string> = {
  default: '推薦排序',
  price_asc: '價格低到高',
  price_desc: '價格高到低',
  stock: '有現貨優先',
};

/** Where the search text is looked for. */
export type SearchScope = 'name' | 'all';

export const STORAGE_LABEL: Record<StorageType, string> = { frozen: '冷凍調理包', ambient: '常溫禮盒', goods: '實體小物' };

export const MAX_PRICE = 100_000;

export interface CatalogState {
  q: string;
  cat: string | null;
  sort: SortKey;
  scope: SearchScope;
  /** Whole TWD, inclusive. */
  min: number | null;
  max: number | null;
  inStock: boolean;
  /** Any vegetarian type (全素、蛋素、奶素、奶蛋素、植物五辛素). */
  veg: boolean;
  storage: StorageType | null;
  /** Allergens the dish must not contain. */
  avoid: string[];
}

export const EMPTY_STATE: CatalogState = { q: '', cat: null, sort: 'default', scope: 'name', min: null, max: null, inStock: false, veg: false, storage: null, avoid: [] };

type Raw = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const many = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? [v] : []);

function price(v: string | string[] | undefined): number | null {
  const s = one(v)?.trim();
  if (!s || !/^\d{1,6}$/.test(s)) return null;
  return Math.min(Number(s), MAX_PRICE);
}

/**
 * Reads the URL. Anything unknown or malformed is dropped (an unknown category
 * or allergen too), and a reversed price range is swapped, so the page never
 * errors on a hand-edited link.
 */
export function parseCatalogState(raw: Raw, menu: Pick<ProductWithStock, 'category' | 'allergens'>[]): CatalogState {
  const cats = new Set(menu.map((p) => p.category));
  const allergens = new Set(allergenOptions(menu));
  const cat = one(raw.cat);
  const sort = one(raw.sort);
  const storage = one(raw.storage);
  let min = price(raw.min);
  let max = price(raw.max);
  if (min !== null && max !== null && min > max) [min, max] = [max, min];
  return {
    q: normalizeQuery(raw.q),
    cat: cat && cats.has(cat) ? cat : null,
    sort: sort && Object.hasOwn(SORT_LABEL, sort) ? (sort as SortKey) : 'default',
    scope: one(raw.scope) === 'all' ? 'all' : 'name',
    min,
    max,
    inStock: one(raw.stock) === '1',
    veg: one(raw.veg) === '1',
    storage: storage && Object.hasOwn(STORAGE_LABEL, storage) ? (storage as StorageType) : null,
    avoid: [...new Set(many(raw.avoid).flatMap(sameAllergen))].filter((a) => allergens.has(a)).sort(),
  };
}

/** The canonical URL of a state; empty parts are left out. */
export function catalogUrl(s: CatalogState): string {
  const qs = new URLSearchParams();
  if (s.q) qs.set('q', s.q);
  if (s.cat) qs.set('cat', s.cat);
  if (s.q && s.scope === 'all') qs.set('scope', 'all');
  if (s.min !== null) qs.set('min', String(s.min));
  if (s.max !== null) qs.set('max', String(s.max));
  if (s.inStock) qs.set('stock', '1');
  if (s.veg) qs.set('veg', '1');
  if (s.storage) qs.set('storage', s.storage);
  for (const a of s.avoid) qs.append('avoid', a);
  if (s.sort !== 'default') qs.set('sort', s.sort);
  const str = qs.toString();
  return str ? `/products?${str}` : '/products';
}

/**
 * Labels that mean the same allergen for someone who avoids it, the legal name first. Dishes are
 * labelled by hand, so both turn up; missing one would show a dish the customer cannot eat.
 */
const SAME_ALLERGEN = [
  ['含麩質之穀物', '小麥'],
  ['牛奶及乳製品', '乳製品'],
];
const sameAllergen = (a: string) => SAME_ALLERGEN.find((names) => names.includes(a)) ?? [a];

/** Allergens that appear on the menu, one name each, in a stable order (「無」 is not an allergen). */
export function allergenOptions(menu: Pick<ProductWithStock, 'allergens'>[]): string[] {
  const used = new Set(menu.flatMap((p) => p.allergens).filter((a) => a && a !== '無'));
  const shown = [...used].map((a) => sameAllergen(a).find((name) => used.has(name)) ?? a);
  return [...new Set(shown)].sort((a, b) => a.localeCompare(b, 'zh-Hant'));
}

/** How many advanced conditions are on (search text and category not counted). */
export function activeFilterCount(s: CatalogState): number {
  return [s.scope === 'all' && s.q, s.min !== null, s.max !== null, s.inStock, s.veg, s.storage, s.avoid.length > 0].filter(Boolean).length;
}

type CatalogProduct = Pick<ProductWithStock, 'name' | 'category' | 'price' | 'available' | 'dietType' | 'storageType' | 'allergens' | 'description' | 'ingredients'>;

function matches(p: CatalogProduct, s: CatalogState): boolean {
  const text = s.scope === 'all' ? [p.name, p.description, ...p.ingredients].join(' ') : p.name;
  if (!matchesQuery(text, s.q)) return false;
  if (s.min !== null && p.price < s.min) return false;
  if (s.max !== null && p.price > s.max) return false;
  if (s.inStock && p.available <= 0) return false;
  if (s.veg && (p.dietType === 'meat' || p.dietType === '')) return false;
  if (s.storage && p.storageType !== s.storage) return false;
  if (s.avoid.flatMap(sameAllergen).some((a) => p.allergens.includes(a))) return false;
  return true;
}

export interface CatalogResult<T> {
  results: T[];
  /** Matches across every category (the category itself not applied). */
  matchesAnyCategory: number;
  categories: { name: string; count: number }[];
}

/** Applies every condition, then the category, then the sort (stable: menu order breaks ties). */
export function applyCatalog<T extends CatalogProduct>(all: T[], s: CatalogState): CatalogResult<T> {
  const names = [...new Set(all.map((p) => p.category))];
  const matched = all.filter((p) => matches(p, s));
  const inCat = s.cat ? matched.filter((p) => p.category === s.cat) : matched;
  const order = new Map(all.map((p, i) => [p, i]));
  const by: Record<SortKey, (a: T, b: T) => number> = {
    default: () => 0,
    price_asc: (a, b) => a.price - b.price,
    price_desc: (a, b) => b.price - a.price,
    stock: (a, b) => Number(b.available > 0) - Number(a.available > 0),
  };
  const results = [...inCat].sort((a, b) => by[s.sort](a, b) || order.get(a)! - order.get(b)!);
  return {
    results,
    matchesAnyCategory: matched.length,
    categories: names.map((name) => ({ name, count: matched.filter((p) => p.category === name).length })),
  };
}
