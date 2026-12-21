/**
 * Cover photos for the column articles (Gemini-generated illustrations, public/columns/slug.jpg).
 * Kept apart from columns.ts because that file is generated from docs/omo-column-articles.md.
 * An article without an entry shows no cover.
 */
const COVERS: Record<string, string> = {
  'blessings-in-dish-names': '/columns/blessings-in-dish-names.jpg',
  'home-banquet-portions': '/columns/home-banquet-portions.jpg',
  'prep-timeline': '/columns/prep-timeline.jpg',
  'heating-guide': '/columns/heating-guide.jpg',
  'seasonal-menus': '/columns/seasonal-menus.jpg',
  gifting: '/columns/gifting.jpg',
  plating: '/columns/plating.jpg',
  'seating-etiquette': '/columns/seating-etiquette.jpg',
  'first-order': '/columns/first-order.jpg',
};

export function columnCover(slug: string): string | undefined {
  return COVERS[slug];
}
