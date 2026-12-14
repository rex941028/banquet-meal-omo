import { describe, expect, it } from 'vitest';
import { detectVoucherKind, isTransferOverdue, normalizeVoucherCode, sortWalletVouchers } from '@/lib/vouchers/rules';
import type { Voucher } from '@/types/domain';

function makeVoucher(patch: Partial<Voucher>): Voucher {
  return {
    id: 'v-1',
    code: 'PK-123456',
    kind: 'pickup',
    status: 'active',
    memberId: 'm-1',
    orderId: 'o-1',
    locationId: 'st-hall',
    slotLabel: '門市營業時間內',
    title: '自取取貨憑證',
    rules: '',
    validUntil: '2026-12-20T00:00:00Z',
    issuedAt: '2026-12-14T00:00:00Z',
    usedAt: null,
    usedBy: null,
    boundLotNo: null,
    temperatureChecked: false,
    failureReason: null,
    ...patch,
  };
}

describe('normalizeVoucherCode & detectVoucherKind', () => {
  it('normalizes 6-digit pickup codes and prefixed codes', () => {
    expect(normalizeVoucherCode(' 123456 ')).toBe('PK-123456');
    expect(normalizeVoucherCode('pk-654321')).toBe('PK-654321');
    expect(normalizeVoucherCode('PK998877')).toBe('PK-998877');
    expect(normalizeVoucherCode('rd-112233')).toBe('RD-112233');
    expect(normalizeVoucherCode('CP-778899')).toBe('CP-778899');
    expect(normalizeVoucherCode('bad')).toBeNull();
  });

  it('detects voucher kind from code prefix', () => {
    expect(detectVoucherKind('PK-123456')).toBe('pickup');
    expect(detectVoucherKind('123456')).toBe('pickup');
    expect(detectVoucherKind('RD-123456')).toBe('redemption');
    expect(detectVoucherKind('CP-123456')).toBe('coupon');
  });
});

describe('sortWalletVouchers', () => {
  it('sorts expiring-soon active first, then active, then used/expired', () => {
    const now = new Date('2026-12-14T10:00:00Z');
    const used = makeVoucher({ id: 'used', status: 'used', usedAt: '2026-12-14T09:00:00Z', validUntil: '2026-12-15T00:00:00Z' });
    const activeLater = makeVoucher({ id: 'active-later', status: 'active', validUntil: '2026-12-25T00:00:00Z' });
    const expiringSoon = makeVoucher({ id: 'soon', status: 'active', validUntil: '2026-12-15T12:00:00Z' });
    const expired = makeVoucher({ id: 'expired', status: 'expired', validUntil: '2026-12-10T00:00:00Z' });

    const sorted = sortWalletVouchers([used, activeLater, expired, expiringSoon], now);
    expect(sorted.map((v) => v.id)).toEqual(['soon', 'active-later', 'used', 'expired']);
  });
});

describe('isTransferOverdue', () => {
  it('checks whether expiresAt has passed without mutating order status', () => {
    const now = new Date('2026-12-14T12:00:00Z');
    expect(isTransferOverdue('2026-12-14T11:59:59Z', now)).toBe(true);
    expect(isTransferOverdue('2026-12-14T12:00:00Z', now)).toBe(false);
    expect(isTransferOverdue('2026-12-15T12:00:00Z', now)).toBe(false);
    expect(isTransferOverdue(null, now)).toBe(false);
  });
});
