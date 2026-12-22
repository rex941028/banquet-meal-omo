import { describe, expect, it } from 'vitest';
import { computeQuote } from '@/lib/orders/pricing';
import { formatTWD } from '@/lib/utils';

const base = { pointsBalance: 0, usePoints: false } as const;

describe('computeQuote (spec 31.2, store pickup only)', () => {
  it('[31.7][AC-1] charges no shipping: total equals the subtotal', () => {
    const q = computeQuote({ ...base, lines: [{ unitPrice: 880, qty: 1 }, { unitPrice: 520, qty: 2 }] });
    expect(q).toMatchObject({ subtotal: 1920, pointsUsed: 0, total: 1920 });
  });

  it('[US-04.4][AC-2] points are capped at 20% of the subtotal and the balance (integer floor)', () => {
    const q = computeQuote({ pointsBalance: 9999, usePoints: true, lines: [{ unitPrice: 1279, qty: 1 }] });
    // 20% of 1279 = 255.8 -> 255
    expect(q.pointsUsed).toBe(255);
    expect(q.total).toBe(1024);
    expect(Number.isInteger(q.total)).toBe(true);
  });

  it('[US-04.4][AC-2] uses only the remaining balance when it is below the cap', () => {
    const q = computeQuote({ pointsBalance: 47, usePoints: true, lines: [{ unitPrice: 1280, qty: 1 }] });
    expect(q.pointsUsed).toBe(47);
  });

  it('[US-04.4][AC-1] shows the available points but uses none when the shopper opts out', () => {
    const q = computeQuote({ pointsBalance: 120, usePoints: false, lines: [{ unitPrice: 1280, qty: 1 }] });
    expect(q).toMatchObject({ pointsMax: 120, pointsUsed: 0, total: 1280 });
  });

  it('[US-04.4][AC-2] total is never negative', () => {
    const q = computeQuote({ pointsBalance: 100, usePoints: true, lines: [{ unitPrice: 50, qty: 1 }] });
    expect(q.total).toBeGreaterThanOrEqual(0);
  });

  it('[US-04.4][AC-1] earns 1 point per NT$100 paid', () => {
    expect(computeQuote({ ...base, lines: [{ unitPrice: 1299, qty: 1 }] }).pointsEarned).toBe(12);
  });

  it('[補充][US-16.2][AC-2] rejects non-integer prices so float money never slips in', () => {
    expect(() => computeQuote({ ...base, lines: [{ unitPrice: 99.5, qty: 1 }] })).toThrow();
  });
});

describe('formatTWD', () => {
  it('[補充][US-16.2][AC-1] formats integers with thousands separators', () => {
    expect(formatTWD(1280)).toBe('NT$1,280');
    expect(formatTWD(0)).toBe('NT$0');
  });
  it('[補充][US-16.2][AC-2] throws on floats', () => {
    expect(() => formatTWD(10.5)).toThrow();
  });
});
