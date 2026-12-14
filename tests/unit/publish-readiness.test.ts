import { describe, expect, it } from 'vitest';
import { evaluatePublishReadiness } from '@/lib/products/label';

const validProduct = {
  price: 680,
  ingredients: ['高湯', '蟹肉'],
  allergens: ['甲殼類'],
  netWeightG: 1500,
  storage: '冷凍 −18°C 以下保存',
  shelfLifeDays: 180,
};

describe('evaluatePublishReadiness (31.8 #38)', () => {
  it('blocks publishing when food labels are incomplete', () => {
    const res = evaluatePublishReadiness({ ...validProduct, netWeightG: null }, 5);
    expect(res.canPublish).toBe(false);
    expect(res.missingLabels).toContain('netWeightG');
    expect(res.invalidPrice).toBe(false);
    expect(res.noStock).toBe(false);
  });

  it('blocks publishing when price is zero or negative', () => {
    const zero = evaluatePublishReadiness({ ...validProduct, price: 0 }, 5);
    const neg = evaluatePublishReadiness({ ...validProduct, price: -10 }, 5);
    expect(zero.canPublish).toBe(false);
    expect(zero.invalidPrice).toBe(true);
    expect(neg.canPublish).toBe(false);
    expect(neg.invalidPrice).toBe(true);
  });

  it('blocks publishing when sellable non-expired stock is zero', () => {
    const res = evaluatePublishReadiness(validProduct, 0);
    expect(res.canPublish).toBe(false);
    expect(res.noStock).toBe(true);
    expect(res.reasons.some((r) => r.includes('庫存'))).toBe(true);
  });

  it('allows publishing when labels, positive price, and sellable stock are all present', () => {
    const res = evaluatePublishReadiness(validProduct, 1);
    expect(res).toEqual({
      canPublish: true,
      missingLabels: [],
      invalidPrice: false,
      noStock: false,
      reasons: [],
    });
  });

  it('treats NaN netWeightG or shelfLifeDays as missing food labels', () => {
    const res = evaluatePublishReadiness({ ...validProduct, netWeightG: Number.NaN, shelfLifeDays: Number.NaN }, 5);
    expect(res.canPublish).toBe(false);
    expect(res.missingLabels).toEqual(['netWeightG', 'shelfLifeDays']);
  });
});
