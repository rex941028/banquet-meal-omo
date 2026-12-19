import { beforeEach, describe, expect, it } from 'vitest';
import { memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { SEED_PRODUCTS } from '@/lib/data/seed';
import { DIET_TYPE_LABEL, additivesText, isLabelComplete, missingLabelFields } from '@/lib/products/label';
import type { LabelUpdate } from '@/lib/data/repo';

beforeEach(() => resetMemoryStore());

const toUpdate = (slug: string, patch: Partial<LabelUpdate> = {}): LabelUpdate => {
  const p = SEED_PRODUCTS.find((x) => x.slug === slug)!;
  return {
    name: p.name,
    price: p.price,
    servings: p.servings,
    category: p.category,
    description: p.description,
    ingredients: p.ingredients,
    allergens: p.allergens,
    netWeightG: p.netWeightG,
    storage: p.storage,
    shelfLifeDays: p.shelfLifeDays,
    heating: p.heating,
    storageType: p.storageType,
    dietType: p.dietType,
    ingredientOrigin: p.ingredientOrigin,
    madeIn: p.madeIn,
    additives: p.additives,
    makerName: p.makerName,
    makerPhone: p.makerPhone,
    makerAddress: p.makerAddress,
    liabilityInsuranceNo: p.liabilityInsuranceNo,
    foodBusinessRegNo: p.foodBusinessRegNo,
    ...patch,
  };
};

describe('[12.19] legal food information on the product page', () => {
  it('[12.19][AC-1] every product on sale carries all legal fields', async () => {
    const onSale = await memoryRepo.listProducts();
    expect(onSale.length).toBeGreaterThan(0);
    for (const p of onSale) {
      expect(isLabelComplete(p), p.slug).toBe(true);
      expect(Object.keys(DIET_TYPE_LABEL)).toContain(p.dietType);
      expect(p.foodBusinessRegNo, p.slug).toContain('示意');
      expect(p.liabilityInsuranceNo, p.slug).toContain('示意');
    }
    const cake = onSale.find((p) => p.slug === 'ec-bakery-001')!;
    expect(DIET_TYPE_LABEL[cake.dietType as keyof typeof DIET_TYPE_LABEL]).toBe('奶蛋素');
  });

  it('[12.19][AC-2] a product missing a legal field cannot go on sale and the missing fields are listed', async () => {
    await memoryRepo.setProductActive('ec-sp-001', false);
    const saved = await memoryRepo.updateProduct('ec-sp-001', toUpdate('ec-sp-001', { foodBusinessRegNo: ' ', dietType: '' }));
    expect(saved.status).toBe('draft');
    expect(missingLabelFields(saved)).toEqual(['dietType', 'foodBusinessRegNo']);
    const res = await memoryRepo.setProductActive('ec-sp-001', true);
    expect(res.ok).toBe(false);
    const onSale = await memoryRepo.listProducts();
    expect(onSale.some((p) => p.slug === 'ec-sp-001')).toBe(false);
  });

  it('[12.19][AC-2] editing an on-sale product so a legal field is empty takes it off sale', async () => {
    const saved = await memoryRepo.updateProduct('ec-sp-002', toUpdate('ec-sp-002', { additives: [] }));
    expect(saved.isActive).toBe(false);
    expect(missingLabelFields(saved)).toEqual(['additives']);
  });

  it('[12.19][AC-3] no additives shows 「無」, otherwise the list', () => {
    expect(additivesText(['無'])).toBe('無');
    expect(additivesText([])).toBe('無');
    expect(additivesText(['亞硫酸鹽', '己二烯酸鉀'])).toBe('亞硫酸鹽、己二烯酸鉀');
    expect(SEED_PRODUCTS.find((p) => p.slug === 'ec-mt-003')!.additives).toEqual(['亞硫酸鹽']);
  });
});
