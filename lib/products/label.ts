import type { Product } from '@/types/domain';

/** Food-labeling fields required before a product may go on sale (domain rule 6). */
export const LABEL_FIELDS = [
  { key: 'ingredients', label: '內容物／成分', hint: '依含量多寡排列' },
  { key: 'allergens', label: '過敏原', hint: '例如甲殼類、大豆、蛋；沒有請填「無」' },
  { key: 'netWeightG', label: '淨重（公克）', hint: '例如 1200' },
  { key: 'storage', label: '保存方式', hint: '例如冷凍 −18°C 以下保存' },
  { key: 'shelfLifeDays', label: '有效期限（天）', hint: '例如 365' },
] as const;

export type LabelFieldKey = (typeof LABEL_FIELDS)[number]['key'];

type LabelSource = Pick<Product, LabelFieldKey>;

export function missingLabelFields(p: LabelSource): LabelFieldKey[] {
  const missing: LabelFieldKey[] = [];
  if (p.ingredients.length === 0) missing.push('ingredients');
  if (p.allergens.length === 0) missing.push('allergens');
  if (p.netWeightG === null || !Number.isFinite(p.netWeightG) || p.netWeightG <= 0) missing.push('netWeightG');
  if (p.storage.trim() === '') missing.push('storage');
  if (p.shelfLifeDays === null || !Number.isFinite(p.shelfLifeDays) || p.shelfLifeDays <= 0) missing.push('shelfLifeDays');
  return missing;
}

export function isLabelComplete(p: LabelSource): boolean {
  return missingLabelFields(p).length === 0;
}

export interface PublishReadiness {
  canPublish: boolean;
  missingLabels: LabelFieldKey[];
  invalidPrice: boolean;
  noStock: boolean;
  reasons: string[];
}

/** Strict publish readiness check (31.8 #38): food labels + positive price + sellable stock. */
export function evaluatePublishReadiness(p: LabelSource & { price: number }, sellableStock: number): PublishReadiness {
  const missingLabels = missingLabelFields(p);
  const invalidPrice = !Number.isInteger(p.price) || p.price <= 0;
  const noStock = sellableStock <= 0;
  const reasons: string[] = [];
  if (missingLabels.length > 0) reasons.push(`食品標示尚缺 ${missingLabels.length} 項`);
  if (invalidPrice) reasons.push('售價必須大於 NT$0');
  if (noStock) reasons.push('尚無未過期可售庫存，請先新增進貨批號');
  return {
    canPublish: missingLabels.length === 0 && !invalidPrice && !noStock,
    missingLabels,
    invalidPrice,
    noStock,
    reasons,
  };
}

/** Splits 「糯米、紅蟳, 香菇」 style input into a clean list. */
export function splitList(input: string): string[] {
  return input
    .split(/[、,，\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}
