/**
 * 補充 US-13.6: month-ahead what-if model (decision support), adapted from the
 * Innovation-Design 揪居家「門市營運」保守／基準／樂觀 scenarios and 投資效益.
 * Pure and client-safe. Money is integer TWD.
 */

export interface SimInput {
  /** Paid orders per day. */
  dailyOrders: number;
  /** Average order value, NT$. */
  aov: number;
  /** Food cost share of revenue, 0–1 (調理包代工＋包材). */
  costRate: number;
  /** Paid orders not picked up, 0–1. Frozen items are written off. */
  overdueRate: number;
  /** Points given back as discount, 0–1 of revenue (1 point per NT$100 = 1%). */
  pointsRate: number;
  /** Rent, staff, freezer power, platform fees per month, NT$. */
  fixedMonthly: number;
}

export interface SimResult {
  revenue: number;
  foodCost: number;
  overdueLoss: number;
  pointsCost: number;
  grossProfit: number;
  net: number;
  margin: number;
  /** Orders per day needed to cover fixed cost; null when each order loses money. */
  breakEvenDaily: number | null;
}

export type ScenarioKey = 'low' | 'base' | 'high';

export const SCENARIOS: { key: ScenarioKey; label: string; orders: number; aov: number; overdue: number }[] = [
  { key: 'low', label: '保守', orders: 0.75, aov: 0.95, overdue: 1.5 },
  { key: 'base', label: '基準', orders: 1, aov: 1, overdue: 1 },
  { key: 'high', label: '樂觀', orders: 1.3, aov: 1.05, overdue: 0.7 },
];

export const DEFAULT_INPUT: SimInput = {
  dailyOrders: 8,
  aov: 1200,
  costRate: 0.45,
  overdueRate: 0.05,
  pointsRate: 0.01,
  fixedMonthly: 120_000,
};

const DAYS_PER_MONTH = 30;
export const AMBIENT_SHARE = 0.3;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

export function sanitize(i: SimInput): SimInput {
  return {
    dailyOrders: clamp(i.dailyOrders, 0, 1000),
    aov: Math.round(clamp(i.aov, 0, 100_000)),
    costRate: clamp(i.costRate, 0, 1),
    overdueRate: clamp(i.overdueRate, 0, 1),
    pointsRate: clamp(i.pointsRate, 0, 0.2),
    fixedMonthly: Math.round(clamp(i.fixedMonthly, 0, 100_000_000)),
  };
}

export function simulate(raw: SimInput): SimResult {
  const i = sanitize(raw);
  const revenue = Math.round(i.dailyOrders * DAYS_PER_MONTH * i.aov);
  const foodCost = Math.round(revenue * i.costRate);
  // Overdue frozen items are written off but not refunded (disclosed at checkout); ambient
  // items are refunded (#74). AMBIENT_SHARE estimates how much of an overdue order is refunded.
  const overdueLoss = Math.round(revenue * i.overdueRate * AMBIENT_SHARE);
  const pointsCost = Math.round(revenue * i.pointsRate);
  const grossProfit = revenue - foodCost - overdueLoss - pointsCost;
  const net = grossProfit - i.fixedMonthly;
  const perOrder = i.aov * (1 - i.costRate - i.pointsRate - i.overdueRate * AMBIENT_SHARE);
  return {
    revenue,
    foodCost,
    overdueLoss,
    pointsCost,
    grossProfit,
    net,
    margin: revenue > 0 ? net / revenue : 0,
    breakEvenDaily: perOrder > 0 ? Math.ceil((i.fixedMonthly / perOrder / DAYS_PER_MONTH) * 10) / 10 : null,
  };
}

/** Applies a scenario's multipliers to the base input. */
export function scenarioInput(base: SimInput, key: ScenarioKey): SimInput {
  const s = SCENARIOS.find((x) => x.key === key) ?? { orders: 1, aov: 1, overdue: 1 };
  return sanitize({ ...base, dailyOrders: base.dailyOrders * s.orders, aov: base.aov * s.aov, overdueRate: base.overdueRate * s.overdue });
}

/** Base case from what actually happened; falls back to defaults when there is too little data. */
export function baseFromActuals(a: { orders: number; days: number; aov: number; overdueRate: number }): SimInput {
  if (a.orders < 5) return DEFAULT_INPUT;
  return sanitize({
    ...DEFAULT_INPUT,
    dailyOrders: Math.round((a.orders / a.days) * 10) / 10,
    aov: a.aov,
    overdueRate: a.overdueRate,
  });
}
