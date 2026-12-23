// Member tiers (spec 21.1, #90). The database is the source of truth
// (_member_tier_for, _refresh_member_tier and _fulfill_paid_order in
// supabase/migrations/20261219250000_member_tiers.sql); this module mirrors it
// for the demo data driver and the account page. Change both together.
import { PRICING_RULES } from '@/lib/orders/pricing';

export type MemberTier = 'regular' | 'silver' | 'gold';

export interface TierRule {
  tier: MemberTier;
  label: string;
  /** Spend (integer TWD) over the last 12 months needed to reach this tier. */
  minSpend: number;
  /** Points multiplier in percent: 150 means 1.5 times the base rate. */
  multiplierPct: number;
}

/** Provisional thresholds — confirm with the venue. Ordered from lowest to highest. */
export const TIER_RULES: readonly TierRule[] = [
  { tier: 'regular', label: '一般會員', minSpend: 0, multiplierPct: 100 },
  { tier: 'silver', label: '銀卡會員', minSpend: 3000, multiplierPct: 150 },
  { tier: 'gold', label: '金卡會員', minSpend: 8000, multiplierPct: 200 },
] as const;

/** Spend counts picked-up orders from this many months back. */
export const TIER_WINDOW_MONTHS = 12;

export const tierRule = (tier: MemberTier): TierRule => TIER_RULES.find((r) => r.tier === tier) ?? TIER_RULES[0]!;

/** The highest tier whose threshold the spend reaches. */
export function tierFor(spend: number): TierRule {
  let best = TIER_RULES[0]!;
  for (const r of TIER_RULES) if (spend >= r.minSpend) best = r;
  return best;
}

/** Points earned on a paid total at a tier: floor(total / 100 × multiplier), integers only. */
export function tierPointsFor(total: number, multiplierPct: number): number {
  const amount = Math.max(Math.trunc(total), 0);
  return Math.floor((amount * multiplierPct) / (PRICING_RULES.twdPerPoint * 100));
}

/** Start of the spend window at `now`: the same moment 12 months earlier. */
export function tierWindowStart(now: Date): Date {
  const d = new Date(now.getTime());
  d.setUTCMonth(d.getUTCMonth() - TIER_WINDOW_MONTHS);
  return d;
}

export interface TierSpendOrder {
  total: number;
  pickedUpAt: string | null;
  status: string;
  /** Money already refunded for returns of this order. */
  returnRefunds: number;
}

/** Net spend in the window: picked-up (or later returned) orders, minus what returns refunded. */
export function tierSpend(orders: TierSpendOrder[], now: Date): number {
  const from = tierWindowStart(now).getTime();
  return orders
    .filter((o) => (o.status === 'picked_up' || o.status === 'returned') && o.pickedUpAt && new Date(o.pickedUpAt).getTime() > from)
    .reduce((sum, o) => sum + Math.max(o.total - o.returnRefunds, 0), 0);
}

/** What the next tier needs, or null at the top tier. */
export function nextTier(spend: number): { rule: TierRule; need: number } | null {
  const next = TIER_RULES.find((r) => r.minSpend > spend);
  return next ? { rule: next, need: next.minSpend - spend } : null;
}

export const multiplierText = (pct: number): string => `${pct % 100 === 0 ? pct / 100 : (pct / 100).toFixed(1)} 倍`;
