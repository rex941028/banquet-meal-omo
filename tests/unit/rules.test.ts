import { describe, expect, it } from 'vitest';
import { isLabelComplete, missingLabelFields, splitList } from '@/lib/products/label';
import { maskPhone, normalizeTwPhone } from '@/lib/utils';
import { SEED_PRODUCTS } from '@/lib/data/seed';

describe('food label (US-2.3, domain rule 6)', () => {
  it('a complete product passes', () => {
    expect(isLabelComplete(SEED_PRODUCTS[0]!)).toBe(true);
  });
  it('lists every missing field', () => {
    expect(missingLabelFields(SEED_PRODUCTS[4]!)).toEqual(['netWeightG', 'storage', 'shelfLifeDays']);
  });
  it('splits Chinese and Latin separators', () => {
    expect(splitList('糯米、紅蟳, 香菇，蝦米\n')).toEqual(['糯米', '紅蟳', '香菇', '蝦米']);
  });
});

describe('phone numbers (US-1.1, domain rule 8)', () => {
  it('normalizes common formats', () => {
    expect(normalizeTwPhone('0912 345 678')).toBe('0912345678');
    expect(normalizeTwPhone('+886-912-345-678')).toBe('0912345678');
    expect(normalizeTwPhone('02 1234 5678')).toBeNull();
  });
  it('masks phones for display and logs', () => {
    expect(maskPhone('0912345678')).toBe('0912-***-678');
  });
});
