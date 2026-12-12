import { describe, expect, it } from 'vitest';
import { EXPIRING_SOON_DAYS, lotExpiryStatus } from '@/lib/inventory/expiry';

describe('lotExpiryStatus', () => {
  const now = new Date('2026-12-12T10:00:00+08:00');

  it('marks dates before today (Asia/Taipei) as expired', () => {
    expect(lotExpiryStatus('2026-12-11', now)).toEqual({ status: 'expired' });
  });

  it('marks today (0 days left) and up to EXPIRING_SOON_DAYS as expiring_soon', () => {
    expect(EXPIRING_SOON_DAYS).toBe(30);
    expect(lotExpiryStatus('2026-12-12', now)).toEqual({ status: 'expiring_soon', daysLeft: 0 });
    expect(lotExpiryStatus('2027-01-11', now)).toEqual({ status: 'expiring_soon', daysLeft: 30 });
  });

  it('marks dates beyond EXPIRING_SOON_DAYS as ok', () => {
    expect(lotExpiryStatus('2027-01-12', now)).toEqual({ status: 'ok', daysLeft: 31 });
  });

  it('uses Asia/Taipei calendar date across UTC midnight boundaries', () => {
    // 2026-12-11T17:00:00Z is 2026-12-12 01:00 in Asia/Taipei.
    const crossMidnight = new Date('2026-12-11T17:00:00Z');
    expect(lotExpiryStatus('2026-12-11', crossMidnight)).toEqual({ status: 'expired' });
    expect(lotExpiryStatus('2026-12-12', crossMidnight)).toEqual({ status: 'expiring_soon', daysLeft: 0 });
  });
});
