// 12.19 法定食品資訊的展示資料。這是課程專題的虛構店家，廠商資料、產品責任險字號、
// 食品業者登錄字號都不是真的，所以一律標「示意」；正式販售前要換成會館提供的資料。
// 葷素與食品添加物是依各商品的成分表推得（成分表沒有列出添加物的填「無」）。
// 跟 supabase/seed.sql 最後的「法定食品資訊」段落保持一致。
import type { DietType, Product } from '@/types/domain';
import { SITE } from '@/lib/content/site';

export type LegalLabelKey =
  | 'dietType'
  | 'ingredientOrigin'
  | 'madeIn'
  | 'additives'
  | 'makerName'
  | 'makerPhone'
  | 'makerAddress'
  | 'liabilityInsuranceNo'
  | 'foodBusinessRegNo';

/** Seed rows may leave the 12.19 fields out; withLegalLabel() fills in the demo values. */
export type SeedProduct = Omit<Product, LegalLabelKey> & Partial<Pick<Product, LegalLabelKey>>;

export const DEMO_FOOD_BUSINESS = {
  ingredientOrigin: '臺灣（示意）',
  madeIn: '臺灣新北市新莊區（示意）',
  makerName: `${SITE.storeName}（示意）`,
  makerPhone: '02-0000-0000（示意，非真實電話）',
  makerAddress: SITE.address,
  liabilityInsuranceNo: '示意 0000-000000（非真實字號）',
  foodBusinessRegNo: '示意 F-000000000-00000-0（非真實字號）',
} as const;

/** 不含肉類、海鮮、豬油的商品（依成分表）；其餘都是葷。菜單 28 道的兩道甜湯也列在這裡。 */
const DIET_BY_SLUG: Record<string, DietType> = {
  'ec-bakery-001': 'lacto_ovo',
  'ec-bakery-002': 'lacto_ovo',
  'ec-ds-001': 'lacto',
  'ec-ds-002': 'vegan',
};

/** 成分表或過敏原有寫到的添加物；沒寫的填「無」。 */
const ADDITIVES_BY_SLUG: Record<string, string[]> = {
  'ec-mt-003': ['亞硫酸鹽'],
};

export function withLegalLabel(p: SeedProduct): Product {
  return {
    ...p,
    dietType: p.dietType ?? DIET_BY_SLUG[p.slug] ?? 'meat',
    ingredientOrigin: p.ingredientOrigin ?? DEMO_FOOD_BUSINESS.ingredientOrigin,
    madeIn: p.madeIn ?? DEMO_FOOD_BUSINESS.madeIn,
    additives: p.additives ?? ADDITIVES_BY_SLUG[p.slug] ?? ['無'],
    makerName: p.makerName ?? DEMO_FOOD_BUSINESS.makerName,
    makerPhone: p.makerPhone ?? DEMO_FOOD_BUSINESS.makerPhone,
    makerAddress: p.makerAddress ?? DEMO_FOOD_BUSINESS.makerAddress,
    liabilityInsuranceNo: p.liabilityInsuranceNo ?? DEMO_FOOD_BUSINESS.liabilityInsuranceNo,
    foodBusinessRegNo: p.foodBusinessRegNo ?? DEMO_FOOD_BUSINESS.foodBusinessRegNo,
  };
}
