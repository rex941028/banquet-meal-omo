// Back-office analytics (補充 US-13). Money is integer TWD; rates are 0–1.
import type { InventoryLot, Order, PointEntry, Product, Refund } from '@/types/domain';
import type { StockAlert } from '@/lib/inventory/alerts';

export type AnalyticsDays = 7 | 30 | 90;

/** A return as analytics needs it: when, which order, how many of each product. */
export interface AnalyticsReturn {
  id: string;
  orderId: string;
  createdAt: string;
  items: { productId: string; qty: number }[];
}

/** Raw rows the report is computed from. Read-only; no names, phones or chat text. */
export interface AnalyticsSource {
  /** True in demo mode: some rows are generated sample history, and the page says so. */
  sample: boolean;
  orders: Order[];
  products: Product[];
  lots: InventoryLot[];
  pointEntries: PointEntry[];
  returns: AnalyticsReturn[];
  refunds: Refund[];
  /** Chat turns waiting for a human (count only). */
  openChatFollowups: number;
  /** 30.3 low-stock and lot-expiry alerts as they stand now (safety stock per product, expired lots excluded). */
  stockAlerts: StockAlert[];
}

export interface DailyPoint {
  /** Taipei calendar day 'YYYY-MM-DD'. */
  day: string;
  revenue: number;
  orders: number;
}

export interface ProductRank {
  productId: string;
  name: string;
  category: string;
  qty: number;
  revenue: number;
  /** Paid orders that still hold this product after returns. */
  orders: number;
}

export interface CategoryShare {
  category: string;
  revenue: number;
  qty: number;
  orders: number;
  share: number;
}

/** Taipei calendar days, inclusive. `preset` is set when it came from the 7/30/90 switch. */
export interface ReportRange {
  from: string;
  to: string;
  days: number;
  preset: AnalyticsDays | null;
}

export interface LotAlert {
  lotId: string;
  productName: string;
  lotNo: string;
  expiresOn: string;
  qty: number;
  daysLeft: number;
}

export interface SlowMover {
  productId: string;
  name: string;
  onHand: number;
  soldQty: number;
}

export interface AnalyticsReport {
  days: number;
  preset: AnalyticsDays | null;
  from: string;
  to: string;
  sample: boolean;
  revenue: {
    /** Paid amount after returns and refunds (= itemsValue minus the four deductions below). */
    total: number;
    /** Product lines at the price paid, after returns and refunds. */
    itemsValue: number;
    pointsDeducted: number;
    /** Automatic promotion (spec 6.3). */
    promotionDeducted: number;
    /** Add-on prices (US-12.2). */
    addonDeducted: number;
    /** Coupons (spec 21.15). */
    couponDeducted: number;
    orders: number;
    aov: number;
    /** Same-length period just before, for the change arrow. */
    previousTotal: number;
    change: number | null;
    daily: DailyPoint[];
  };
  top: ProductRank[];
  /** Every product sold in the range, best first (the full 銷售報表 table). */
  products: ProductRank[];
  categories: CategoryShare[];
  customers: {
    active: number;
    newCustomers: number;
    returning: number;
    /** Share of active customers with two or more paid orders in the period. */
    repeatRate: number;
    guestOrders: number;
  };
  inventory: {
    onHand: number;
    /** On-hand units ÷ average units sold per day; null when nothing sold. */
    coverDays: number | null;
    expiring: LotAlert[];
    slow: SlowMover[];
  };
  ops: {
    placed: number;
    pickupRate: number;
    overdueRate: number;
    cancelRate: number;
    returnRate: number;
    pointsIssued: number;
    pointsRedeemed: number;
    pointsExpired: number;
    refundsOpen: number;
    refundsOpenAmount: number;
  };
}

export type AlertTone = 'danger' | 'warning' | 'info' | 'success';

export interface TodayAlert {
  key: string;
  tone: AlertTone;
  title: string;
  detail: string;
  count: number;
  href: string;
}

export interface KpiCard {
  key: string;
  group: '結果' | '品質' | '活動';
  label: string;
  value: number | null;
  display: string;
  target: string;
  /** null: no target, only observed. */
  ok: boolean | null;
  n: number;
  source: string;
}

export interface Insight {
  tone: AlertTone;
  text: string;
}

export interface AiSummary {
  /** 'rules' when no model is configured or the call failed; the bullets are still useful. */
  engine: 'gemini' | 'rules';
  bullets: string[];
  note?: string;
}

/** One row of the system status board (補充 US-13.8). */
export interface TableStat {
  table: string;
  label: string;
  /** Information-system layer this table feeds (TPS, MIS, DSS, BI). */
  layer: 'TPS' | 'MIS' | 'DSS' | 'BI';
  rows: number | null;
  latestAt: string | null;
  ok: boolean;
  error?: string;
}
