// Low-stock and lot-expiry alerts (30.3). The database is the source of truth
// (product_stock_settings, stock_alert_snapshot, raise_stock_alerts in
// supabase/migrations/20261219160000_stock_alerts.sql); this module mirrors the
// rules for the demo data driver and the back office. Change both together.

/** Default safety stock per product at the pickup store, when none is set. */
export const DEFAULT_SAFETY_STOCK = 3;
/** Lots expiring within this many days are listed; within EXPIRY_URGENT_DAYS they are urgent. */
export const EXPIRY_WARN_DAYS = 30;
export const EXPIRY_URGENT_DAYS = 7;

export type AlertKind = 'low_stock' | 'expiring' | 'expired';
/** out / low for stock; expired / d7 / d30 for lots. One notification per item and level. */
export type AlertLevel = 'out' | 'low' | 'expired' | 'd7' | 'd30';

export interface StockAlert {
  kind: AlertKind;
  level: AlertLevel;
  productId: string;
  productName: string;
  /** Lot alerts only. */
  lotId: string | null;
  lotNo: string | null;
  locationId: string | null;
  /** low_stock: sellable at the store; lot alerts: units left in the lot. */
  qty: number;
  safetyStock: number | null;
  expiresOn: string | null;
  /** Negative once expired. */
  daysLeft: number | null;
}

export const ALERT_LEVEL_LABEL: Record<AlertLevel, string> = {
  out: '已售完',
  low: '低於安全庫存',
  expired: '已過期，建議報廢',
  d7: '7 天內到期',
  d30: '30 天內到期',
};

const SEVERITY: Record<AlertLevel, number> = { out: 0, expired: 1, d7: 2, low: 3, d30: 4 };

export function sortAlerts<T extends Pick<StockAlert, 'level' | 'daysLeft' | 'qty' | 'productName'>>(alerts: T[]): T[] {
  return [...alerts].sort(
    (a, b) =>
      SEVERITY[a.level] - SEVERITY[b.level] ||
      (a.daysLeft ?? 0) - (b.daysLeft ?? 0) ||
      a.qty - b.qty ||
      a.productName.localeCompare(b.productName, 'zh-Hant'),
  );
}

/** Whole days from the Taipei date of `now` to `expiresOn` (YYYY-MM-DD). */
export function daysUntil(expiresOn: string, now: Date): number {
  const today = new Date(now.getTime() + 8 * 60 * 60_000).toISOString().slice(0, 10);
  return Math.round((Date.parse(`${expiresOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

/** A lot is no longer sellable from the day after its expiry date (Taipei). */
export function lotExpired(expiresOn: string, now: Date): boolean {
  return daysUntil(expiresOn, now) < 0;
}

export function lotLevel(daysLeft: number): AlertLevel | null {
  if (daysLeft < 0) return 'expired';
  if (daysLeft <= EXPIRY_URGENT_DAYS) return 'd7';
  if (daysLeft <= EXPIRY_WARN_DAYS) return 'd30';
  return null;
}

/** Below the safety stock (strictly), or sold out. A safety stock of 0 turns stock alerts off. */
export function stockLevel(available: number, safetyStock: number): AlertLevel | null {
  if (safetyStock <= 0) return null;
  if (available <= 0) return 'out';
  if (available < safetyStock) return 'low';
  return null;
}
