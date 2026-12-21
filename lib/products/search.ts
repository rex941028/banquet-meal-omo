/** US-08.1 / US-08.2: dish-name search with an optional category, kept in the URL (?q=…&cat=…). */

/** Longest search text kept; anything longer is cut, so a pasted paragraph cannot slow the page. */
export const MAX_QUERY_LENGTH = 30;

/**
 * Trims the search text (US-08.1 AC-2), folds full-width letters and digits to
 * half-width (NFKC) and collapses inner spaces. Empty or blank text gives ''.
 */
export function normalizeQuery(raw: string | string[] | undefined): string {
  const text = Array.isArray(raw) ? raw[0] : raw;
  if (!text) return '';
  return text.normalize('NFKC').replace(/\s+/g, ' ').trim().slice(0, MAX_QUERY_LENGTH).trim();
}

/** Spaces and the 「・」 between a dish's nickname and its name do not count when matching. */
function fold(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/[\s・·•．.]/g, '');
}

/** Every space-separated word of the query must be part of the name; an empty query matches everything. */
export function matchesQuery(name: string, query: string): boolean {
  if (!query) return true;
  const target = fold(name);
  return query
    .split(' ')
    .map(fold)
    .filter(Boolean)
    .every((word) => target.includes(word));
}

export interface CatalogFilter<T> {
  /** Products that match both the query and the category. */
  results: T[];
  /** Products that match the query, any category. */
  matchesAnyCategory: number;
  /** Every category of the menu, in menu order, with how many query matches it has. */
  categories: { name: string; count: number }[];
  /** The category in effect; an unknown ?cat= is ignored and gives null. */
  category: string | null;
}

export function filterCatalog<T extends { name: string; category: string }>(all: T[], query: string, cat: string | undefined): CatalogFilter<T> {
  const names = [...new Set(all.map((p) => p.category))];
  const matched = all.filter((p) => matchesQuery(p.name, query));
  const category = cat && names.includes(cat) ? cat : null;
  return {
    results: category ? matched.filter((p) => p.category === category) : matched,
    matchesAnyCategory: matched.length,
    categories: names.map((name) => ({ name, count: matched.filter((p) => p.category === name).length })),
    category,
  };
}

/** Builds /products?q=…&cat=… leaving out empty parts, so the URL is the whole state (US-08.2 AC-3). */
export function catalogHref(query: string, cat: string | null): string {
  const qs = new URLSearchParams();
  if (query) qs.set('q', query);
  if (cat) qs.set('cat', cat);
  const s = qs.toString();
  return s ? `/products?${s}` : '/products';
}
