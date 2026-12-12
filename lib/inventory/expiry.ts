export const EXPIRING_SOON_DAYS = 30;

export type LotExpiryState =
  | { status: 'expired' }
  | { status: 'expiring_soon'; daysLeft: number }
  | { status: 'ok'; daysLeft: number };

function taipeiTodayIso(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function isoDateToUtcDay(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  return Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1) / 86_400_000;
}

/**
 * Computes shelf-life warning status using the Asia/Taipei calendar date
 * (matching the SQL expired-lot filter in `_inventory_lot_availability`).
 */
export function lotExpiryStatus(expiresOn: string, now = new Date()): LotExpiryState {
  const daysLeft = Math.round(isoDateToUtcDay(expiresOn) - isoDateToUtcDay(taipeiTodayIso(now)));
  if (daysLeft < 0) return { status: 'expired' };
  if (daysLeft <= EXPIRING_SOON_DAYS) return { status: 'expiring_soon', daysLeft };
  return { status: 'ok', daysLeft };
}
