import { describe, expect, it } from 'vitest';
import { isLabelComplete, missingLabelFields, splitList } from '@/lib/products/label';
import { maskPhone, normalizeTwPhone } from '@/lib/utils';
import { SEED_PRODUCTS } from '@/lib/data/seed';

describe('[31.8] food label (domain rule 6)', () => {
  it('[31.8][AC-1] a complete product passes', () => {
    expect(isLabelComplete(SEED_PRODUCTS[0]!)).toBe(true);
  });
  it('[31.8][AC-2] lists every missing field', () => {
    expect(missingLabelFields(SEED_PRODUCTS[2]!)).toEqual(['netWeightG', 'storage', 'shelfLifeDays']);
    expect(missingLabelFields({ ...SEED_PRODUCTS[0]!, makerName: '', additives: [] })).toEqual(['additives', 'makerName']);
  });
  it('[31.8][AC-2] splits Chinese and Latin separators', () => {
    expect(splitList('糯米、紅蟳, 香菇，蝦米\n')).toEqual(['糯米', '紅蟳', '香菇', '蝦米']);
  });
});

describe('[US-04.1] phone numbers (domain rule 8)', () => {
  it('[US-04.1][AC-1] normalizes common formats', () => {
    expect(normalizeTwPhone('0912 345 678')).toBe('0912345678');
    expect(normalizeTwPhone('+886-912-345-678')).toBe('0912345678');
    expect(normalizeTwPhone('02 1234 5678')).toBeNull();
  });
  it('[US-04.1][AC-1] masks phones for display and logs', () => {
    expect(maskPhone('0912345678')).toBe('0912-***-678');
  });
});
