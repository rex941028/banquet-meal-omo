import { describe, expect, it } from 'vitest';
import { consumeFifo, creditExpiry, dueCredits, nextExpiring, refundExpiry } from '@/lib/points/rules';

const credit = (id: string, remaining: number, expiresAt: string, createdAt = '2026-01-01T00:00:00.000Z') => ({
  id,
  remaining,
  expiresAt,
  createdAt,
});

describe('point expiry rules (#8)', () => {
  it('[US-04.3][AC-1] a credit expires 12 months after it was earned', () => {
    expect(creditExpiry(new Date('2026-12-19T02:00:00.000Z')).toISOString()).toBe('2027-12-19T02:00:00.000Z');
  });

  it('[US-04.4][AC-1] spends the credit that expires first', () => {
    const used = consumeFifo([credit('late', 50, '2027-06-01T00:00:00.000Z'), credit('soon', 30, '2027-01-01T00:00:00.000Z')], 40);
    expect(used).toEqual({
      takes: [
        { id: 'soon', qty: 30 },
        { id: 'late', qty: 10 },
      ],
      latestExpiry: '2027-06-01T00:00:00.000Z',
    });
  });

  it('[US-04.4][AC-2] refuses to spend more than the open credits', () => {
    expect(consumeFifo([credit('a', 10, '2027-01-01T00:00:00.000Z')], 11)).toBeNull();
    expect(consumeFifo([credit('a', 0, '2027-01-01T00:00:00.000Z')], 1)).toBeNull();
  });

  it('[US-04.3][AC-1] only credits past their expiry are due', () => {
    const now = new Date('2027-01-01T00:00:00.000Z');
    const due = dueCredits([credit('past', 5, '2026-12-31T23:59:59.000Z'), credit('future', 5, '2027-01-02T00:00:00.000Z')], now);
    expect(due.map((c) => c.id)).toEqual(['past']);
  });

  it('[US-04.4][AC-3] returned points keep their expiry but stay valid at least 30 days', () => {
    const now = new Date('2027-01-01T00:00:00.000Z');
    expect(refundExpiry('2027-06-01T00:00:00.000Z', now).toISOString()).toBe('2027-06-01T00:00:00.000Z');
    expect(refundExpiry('2027-01-05T00:00:00.000Z', now).toISOString()).toBe('2027-01-31T00:00:00.000Z');
    expect(refundExpiry(null, now).toISOString()).toBe('2027-01-31T00:00:00.000Z');
  });

  it('[US-04.3][AC-1] shows the next batch to expire', () => {
    const now = new Date('2027-01-01T00:00:00.000Z');
    expect(nextExpiring([credit('a', 20, '2027-03-01T00:00:00.000Z'), credit('b', 5, '2027-02-01T00:00:00.000Z')], now)).toEqual({
      points: 5,
      expiresAt: '2027-02-01T00:00:00.000Z',
    });
    expect(nextExpiring([], now)).toBeNull();
  });
});
