import type { DietType, Product } from '@/types/domain';

/**
 * Food-labeling fields required before a product may go on sale (domain rule 6, 12.19).
 * Order follows the 食品標示 block on the product page. Keep the rules in sync with
 * public.product_label_missing() in supabase/migrations/20261219140000_product_legal_label.sql.
 */
export const LABEL_FIELDS = [
  { key: 'ingredients', label: '內容物／成分', hint: '依含量多寡排列' },
  { key: 'allergens', label: '過敏原', hint: '例如甲殼類、大豆、蛋；沒有請填「無」' },
  { key: 'netWeightG', label: '淨重（公克）', hint: '例如 1200' },
  { key: 'storage', label: '保存方式', hint: '例如冷凍 −18°C 以下保存' },
  { key: 'shelfLifeDays', label: '有效期限（天）', hint: '例如 365' },
  { key: 'dietType', label: '葷素', hint: '選擇葷、全素、蛋素、奶素、奶蛋素或植物五辛素' },
  { key: 'ingredientOrigin', label: '原料原產地', hint: '例如臺灣；多個產地用頓號分開' },
  { key: 'madeIn', label: '製造地', hint: '例如臺灣新北市' },
  { key: 'additives', label: '食品添加物', hint: '例如亞硫酸鹽；沒有使用請填「無」' },
  { key: 'makerName', label: '廠商名稱', hint: '食品業者的公司或商號名稱' },
  { key: 'makerPhone', label: '廠商電話', hint: '例如 02-2905-0000' },
  { key: 'makerAddress', label: '廠商地址', hint: '完整地址' },
  { key: 'liabilityInsuranceNo', label: '產品責任險字號', hint: '保險單號碼' },
  { key: 'foodBusinessRegNo', label: '食品業者登錄字號', hint: '例如 F-123456789-00000-0' },
] as const;

export type LabelFieldKey = (typeof LABEL_FIELDS)[number]['key'];

type LabelSource = Pick<Product, LabelFieldKey>;

export const DIET_TYPE_LABEL: Record<Exclude<DietType, ''>, string> = {
  meat: '葷',
  vegan: '全素',
  ovo: '蛋素',
  lacto: '奶素',
  lacto_ovo: '奶蛋素',
  five_pungent: '植物五辛素',
};

const TEXT_FIELDS = ['storage', 'ingredientOrigin', 'madeIn', 'makerName', 'makerPhone', 'makerAddress', 'liabilityInsuranceNo', 'foodBusinessRegNo'] as const;

export function missingLabelFields(p: LabelSource): LabelFieldKey[] {
  const empty = new Set<LabelFieldKey>();
  if (p.ingredients.length === 0) empty.add('ingredients');
  if (p.allergens.length === 0) empty.add('allergens');
  if (p.netWeightG === null || p.netWeightG <= 0) empty.add('netWeightG');
  if (p.shelfLifeDays === null || p.shelfLifeDays <= 0) empty.add('shelfLifeDays');
  if (!p.dietType) empty.add('dietType');
  if (p.additives.length === 0) empty.add('additives');
  for (const k of TEXT_FIELDS) if (p[k].trim() === '') empty.add(k);
  return LABEL_FIELDS.map((f) => f.key).filter((k) => empty.has(k));
}

export function isLabelComplete(p: LabelSource): boolean {
  return missingLabelFields(p).length === 0;
}

/** 商品頁顯示用：沒有使用添加物時顯示「無」。 */
export function additivesText(additives: string[]): string {
  const list = additives.filter((a) => a.trim() !== '');
  return list.length === 0 || list.every((a) => a === '無') ? '無' : list.join('、');
}

/** Splits 「糯米、紅蟳, 香菇」 style input into a clean list. */
export function splitList(input: string): string[] {
  return input
    .split(/[、,，\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}
