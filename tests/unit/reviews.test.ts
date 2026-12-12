import { describe, expect, it } from 'vitest';
import { isReviewableStatus, maskAuthorName } from '@/lib/reviews/mask';

describe('maskAuthorName', () => {
  it('masks 3+ char Chinese names keeping first and last character', () => {
    expect(maskAuthorName('陳小美')).toBe('陳○美');
    expect(maskAuthorName('歐陽小美')).toBe('歐○○美');
  });

  it('masks 2-char names keeping only first character', () => {
    expect(maskAuthorName('王姐')).toBe('王○');
  });

  it('masks 1-char or blank names safely', () => {
    expect(maskAuthorName('陳')).toBe('陳○');
    expect(maskAuthorName('   ')).toBe('貴賓');
  });
});

describe('isReviewableStatus', () => {
  it('allows paid, preparing, shipped, delivered, ready_for_pickup, and picked_up', () => {
    expect(isReviewableStatus('paid')).toBe(true);
    expect(isReviewableStatus('preparing')).toBe(true);
    expect(isReviewableStatus('shipped')).toBe(true);
    expect(isReviewableStatus('delivered')).toBe(true);
    expect(isReviewableStatus('ready_for_pickup')).toBe(true);
    expect(isReviewableStatus('picked_up')).toBe(true);
  });

  it('rejects pending_payment, cancelled, and refunded', () => {
    expect(isReviewableStatus('pending_payment')).toBe(false);
    expect(isReviewableStatus('cancelled')).toBe(false);
    expect(isReviewableStatus('refunded')).toBe(false);
  });
});
