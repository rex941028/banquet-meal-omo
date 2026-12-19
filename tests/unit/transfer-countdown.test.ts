import { describe, expect, it } from 'vitest';
import { digitsOnly, holdLeft } from '@/lib/orders/countdown';

const placed = Date.parse('2026-12-19T02:00:00Z');
const expiresAt = new Date(placed + 24 * 3600_000).toISOString();

describe('[31.2] transfer page countdown', () => {
  it('[31.2][AC-1] right after ordering it shows the full 24-hour hold', () => {
    expect(holdLeft(expiresAt, placed)).toMatchObject({ clock: '24:00:00', expired: false, urgent: false });
  });
  it('[31.2][AC-1] counts down hours, minutes and seconds', () => {
    expect(holdLeft(expiresAt, placed + (3600 + 61) * 1000 + 400).clock).toBe('22:58:58');
  });
  it('[31.2][AC-1] turns urgent in the last hour', () => {
    expect(holdLeft(expiresAt, placed + 23.5 * 3600_000).urgent).toBe(true);
  });
  it('[31.2][AC-2] stops at zero and only reports the hold as ended', () => {
    expect(holdLeft(expiresAt, placed + 25 * 3600_000)).toEqual({ expired: true, seconds: 0, clock: '00:00:00', urgent: false });
  });
  it('[31.2][AC-1] copies account numbers as digits only', () => {
    expect(digitsOnly('1234-5678 9012')).toBe('123456789012');
  });
});
