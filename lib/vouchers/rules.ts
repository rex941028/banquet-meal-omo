import type { Voucher, VoucherKind } from '@/types/domain';

const CODE_RE = /^(?:(PK|RD|CP)-?)?(\d{6})$/;
const EXPIRING_SOON_MS = 48 * 60 * 60 * 1000;

export function normalizeVoucherCode(raw: string): string | null {
  const cleaned = raw.trim().toUpperCase();
  const match = cleaned.match(CODE_RE);
  if (!match) return null;
  const prefix = match[1] ?? 'PK';
  return `${prefix}-${match[2]}`;
}

export function extractVoucherDigits(code: string): string {
  const normalized = normalizeVoucherCode(code);
  return normalized ? normalized.slice(3) : code.trim();
}

export function detectVoucherKind(code: string): VoucherKind {
  const upper = code.trim().toUpperCase();
  if (upper.startsWith('RD')) return 'redemption';
  if (upper.startsWith('CP')) return 'coupon';
  return 'pickup';
}

export function isTransferOverdue(expiresAt: string | null, now = new Date()): boolean {
  if (!expiresAt) return false;
  return now.getTime() > new Date(expiresAt).getTime();
}

function walletSortRank(v: Voucher, nowMs: number): number {
  const validUntilMs = new Date(v.validUntil).getTime();
  const active = v.status === 'active' && validUntilMs >= nowMs;
  if (active) {
    return validUntilMs - nowMs <= EXPIRING_SOON_MS ? 0 : 1;
  }
  if (v.status === 'used') return 2;
  return 3;
}

export function sortWalletVouchers(vouchers: readonly Voucher[], now = new Date()): Voucher[] {
  const nowMs = now.getTime();
  return [...vouchers].sort((a, b) => {
    const rankDiff = walletSortRank(a, nowMs) - walletSortRank(b, nowMs);
    if (rankDiff !== 0) return rankDiff;
    if (walletSortRank(a, nowMs) <= 1) {
      return a.validUntil.localeCompare(b.validUntil);
    }
    return b.issuedAt.localeCompare(a.issuedAt);
  });
}
