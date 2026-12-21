import type { ProductWithStock } from '@/types/domain';
import { formatTWD } from '@/lib/utils';
import { normalize } from './normalize';

/** What the shopper asked about a dish. `summary` when no specific field was named. */
export type ProductAspect =
  | 'price'
  | 'servings'
  | 'allergens'
  | 'heating'
  | 'storage'
  | 'ingredients'
  | 'nutrition'
  | 'stock'
  | 'summary';

const ASPECT_WORDS: [ProductAspect, readonly string[]][] = [
  ['stock', ['還有', '有貨', '庫存', '剩', '缺貨', '賣完', '有沒有貨']],
  ['allergens', ['過敏', '堅果', '花生', '海鮮', '蝦', '蟹', '魚', '蛋', '奶', '麩質', '小麥', '甲殼', '芝麻', '大豆', '素']],
  ['heating', ['加熱', '怎麼煮', '微波', '電鍋', '退冰', '解凍', '怎麼熱', '怎麼吃']],
  ['storage', ['保存', '放多久', '期限', '冷凍', '常溫', '冰箱']],
  ['nutrition', ['營養', '熱量', '卡路里', '鈉', '蛋白質']],
  ['ingredients', ['成分', '材料', '用料', '裡面有']],
  ['servings', ['幾人份', '幾個人', '份量', '多大', '幾入', '重量', '幾克', '公克']],
  ['price', ['多少錢', '價格', '價錢', '幾元', '多少', '售價', '貴']],
];

export function detectAspect(text: string): ProductAspect {
  const t = normalize(text);
  for (const [aspect, words] of ASPECT_WORDS) if (words.some((w) => t.includes(w))) return aspect;
  return 'summary';
}

/** Hand-picked short names people actually type, beyond what the product name already contains. */
const ALIASES: Record<string, readonly string[]> = {
  粽: ['粽子', '迷你粽'],
  月餅: ['月餅'],
  綠豆椪: ['綠豆椪', '綠豆凸'],
  流心酥: ['流心酥', '柚香'],
  湯圓: ['湯圓', '火鍋'],
};

/** The descriptive part of a name such as「佛光普照・頂級佛跳牆」→「頂級佛跳牆」, without pack counts. */
export function shortName(name: string): string {
  const parts = name.split('・');
  return (parts[parts.length - 1] ?? name).replace(/（.*?）/g, '').trim();
}

/** Length of the longest common substring, used to tell「佛跳牆」from「頂級佛跳牆」. */
function longestCommon(a: string, b: string): number {
  let best = 0;
  for (let i = 0; i < a.length; i += 1) {
    for (let j = 0; j < b.length; j += 1) {
      let k = 0;
      while (a[i + k] !== undefined && a[i + k] === b[j + k]) k += 1;
      if (k > best) best = k;
    }
  }
  return best;
}

/** Shopper-visible products the question names, best match first. */
export function matchProducts(text: string, products: readonly ProductWithStock[]): ProductWithStock[] {
  const t = normalize(text);
  const scored = products
    .filter((p) => p.isActive && p.status === 'ready')
    .map((p) => {
      const short = shortName(p.name);
      let score = longestCommon(t, short);
      for (const [key, words] of Object.entries(ALIASES)) {
        if (p.name.includes(key) && words.some((w) => t.includes(w))) score = Math.max(score, 3);
      }
      // Two shared characters only count when they are the whole short name or a dish word (米糕, 油飯…).
      if (score === 2 && short.length > 3 && !/(米糕|油飯|雞湯|蹄膀|月餅)/.test(t)) score = 0;
      return { p, score };
    })
    .filter((x) => x.score >= 2);
  const top = Math.max(0, ...scored.map((x) => x.score));
  return scored.filter((x) => x.score === top).map((x) => x.p);
}

export function productHref(p: ProductWithStock): string {
  return `/products/${p.slug}`;
}

function stockLine(p: ProductWithStock): string {
  if (p.available <= 0) return '目前門市暫時沒有貨，可以先看看其他商品，或用 LINE 詢問補貨時間。';
  if (p.available <= 5) return `門市目前還有 ${p.available} 份，數量不多，建議早點下單。`;
  return '門市目前有貨，可以直接下單。';
}

/** One dish, one aspect: every value comes straight from the product row, never paraphrased. */
export function describeProduct(p: ProductWithStock, aspect: ProductAspect): string {
  const name = p.name;
  switch (aspect) {
    case 'price':
      return `${name}售價 ${formatTWD(p.price)}，${p.servings}。`;
    case 'servings':
      return `${name}是${p.servings}${p.netWeightG ? `，淨重約 ${p.netWeightG.toLocaleString('zh-TW')} 公克` : ''}。`;
    case 'allergens': {
      const list = p.allergens.filter((a) => a && a !== '無');
      return list.length
        ? `${name}的過敏原：${list.join('、')}。對食物過敏的話，請以包裝上的標示為準。`
        : `${name}沒有標示過敏原。對食物過敏的話，請以包裝上的標示為準。`;
    }
    case 'heating':
      return p.heating.length
        ? `${name}的加熱方式：${p.heating.join('；')}。`
        : `${name}的加熱方式還沒有登錄，請看包裝說明或問門市。`;
    case 'storage':
      return `${name}：${p.storage || '保存方式請看包裝'}${p.shelfLifeDays ? `，保存 ${p.shelfLifeDays} 天` : ''}。`;
    case 'ingredients':
      return p.ingredients.length ? `${name}的成分：${p.ingredients.join('、')}。` : `${name}的成分請看商品頁。`;
    case 'nutrition':
      return p.nutrition ? `${name}的營養標示：${p.nutrition}` : `${name}還沒有營養標示，請看包裝。`;
    case 'stock':
      return `${name}：${stockLine(p)}`;
    case 'summary':
      return `${name}，${formatTWD(p.price)}，${p.servings}。${p.storage ? `${p.storage}。` : ''}${stockLine(p)}`;
  }
}
