import { PRICING_RULES } from '@/lib/orders/pricing';
import type { ProductWithStock } from '@/types/domain';

export interface BanquetBundle {
  id: string;
  name: string;
  badge: string;
  tagline: string;
  servings: string;
  slugs: readonly string[];
}

export interface ResolvedBundle extends BanquetBundle {
  items: ProductWithStock[];
  totalPrice: number;
  qualifiesFreeShipping: boolean;
  available: boolean;
  soldOutCount: number;
}

export const BANQUET_BUNDLES: readonly BanquetBundle[] = [
  {
    id: 'family-four',
    name: '小家庭四喜圍爐組',
    badge: '最受歡迎',
    tagline: '佛跳牆、紅蟳米糕、東坡肉與魚翅羹一次備齊，週末聚餐 15 分鐘開桌。',
    servings: '4–6 人份・4 道招牌菜',
    slugs: ['fo-tiao-qiang', 'hong-xun-mi-gao', 'dong-po-rou', 'yu-chi-geng'],
  },
  {
    id: 'feast-six',
    name: '團圓辦桌六件組',
    badge: '家族宴客首選',
    tagline: '山珍海味加壓軸甜米糕完整一桌，從熱湯、主菜到甜點全部免備料。',
    servings: '6–8 人份・6 道澎湃菜',
    slugs: [
      'fo-tiao-qiang',
      'suan-rong-ming-xia',
      'wu-gu-ji-tang',
      'hai-xian-xi-lu-rou',
      'ying-hua-xia-you-fan',
      'gui-yuan-ba-bao-fan',
    ],
  },
] as const;

export function resolveBundles(products: readonly ProductWithStock[]): ResolvedBundle[] {
  const bySlug = new Map(products.filter((p) => p.isActive).map((p) => [p.slug, p]));
  return BANQUET_BUNDLES.map((bundle) => {
    const items = bundle.slugs.flatMap((slug) => {
      const p = bySlug.get(slug);
      return p ? [p] : [];
    });
    const totalPrice = items.reduce((sum, p) => sum + p.price, 0);
    const soldOutCount = items.filter((p) => p.available <= 0).length;
    const available = items.length > 0 && soldOutCount < items.length;
    return {
      ...bundle,
      items,
      totalPrice,
      qualifiesFreeShipping: totalPrice >= PRICING_RULES.freeShippingThreshold,
      available,
      soldOutCount,
    };
  });
}
