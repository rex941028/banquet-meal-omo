// Point expiry rules (issues #8, #23, #24). The database is the source of
// truth (_add_points, _refund_order_points and _expire_member_points in
// supabase/migrations); this module mirrors it for the demo data driver and
// the points page. Change both together.
import { PRICING_RULES } from '@/lib/orders/pricing';

const DAY_MS = 24 * 60 * 60_000;

/** A credit that still has points left. */
export interface OpenCredit {
  id: string;
  remaining: number;
  expiresAt: string;
  createdAt: string;
}

/** When a credit earned at `earnedAt` expires: same moment, 12 months later. */
export function creditExpiry(earnedAt: Date): Date {
  const d = new Date(earnedAt.getTime());
  d.setUTCMonth(d.getUTCMonth() + PRICING_RULES.pointsValidMonths);
  return d;
}

/** Returned points keep the latest expiry they were spent from, but stay valid at least 30 days. */
export function refundExpiry(sourceExpiresAt: string | null, now: Date): Date {
  const floor = now.getTime() + PRICING_RULES.refundedPointsMinDays * DAY_MS;
  const source = sourceExpiresAt ? new Date(sourceExpiresAt).getTime() : 0;
  return new Date(Math.max(floor, source));
}

/** Credits whose expiry has passed at `now` (they expire in full). */
export function dueCredits<T extends OpenCredit>(credits: T[], now: Date): T[] {
  return credits.filter((c) => c.remaining > 0 && new Date(c.expiresAt).getTime() <= now.getTime());
}

export interface Consumption {
  takes: { id: string; qty: number }[];
  /** Latest expiry among the credits used; null when nothing was taken. */
  latestExpiry: string | null;
}

/**
 * Spend `points` from open credits, earliest expiry first. Returns null when the
 * open credits cannot cover it; the caller must refuse rather than overdraw.
 */
export function consumeFifo(credits: OpenCredit[], points: number): Consumption | null {
  if (!Number.isInteger(points) || points <= 0) return { takes: [], latestExpiry: null };
  const ordered = credits
    .filter((c) => c.remaining > 0)
    .sort((a, b) => a.expiresAt.localeCompare(b.expiresAt) || a.createdAt.localeCompare(b.createdAt));
  const takes: Consumption['takes'] = [];
  let need = points;
  let latestExpiry: string | null = null;
  for (const c of ordered) {
    if (need === 0) break;
    const qty = Math.min(need, c.remaining);
    takes.push({ id: c.id, qty });
    need -= qty;
    if (!latestExpiry || c.expiresAt > latestExpiry) latestExpiry = c.expiresAt;
  }
  return need === 0 ? { takes, latestExpiry } : null;
}

/** The next batch of points to expire, for the "即將到期" line on the points page. */
export function nextExpiring(credits: OpenCredit[], now: Date): { points: number; expiresAt: string } | null {
  const open = credits
    .filter((c) => c.remaining > 0 && new Date(c.expiresAt).getTime() > now.getTime())
    .sort((a, b) => a.expiresAt.localeCompare(b.expiresAt));
  const first = open[0];
  if (!first) return null;
  const day = first.expiresAt.slice(0, 10);
  const points = open.filter((c) => c.expiresAt.slice(0, 10) === day).reduce((sum, c) => sum + c.remaining, 0);
  return { points, expiresAt: first.expiresAt };
}

/** Credits that expire within the reminder window (30 days) and still have points left. */
export function creditsToRemind<T extends OpenCredit>(credits: T[], now: Date): T[] {
  const until = now.getTime() + PRICING_RULES.pointsReminderDays * DAY_MS;
  return credits.filter((c) => {
    const at = new Date(c.expiresAt).getTime();
    return c.remaining > 0 && at > now.getTime() && at <= until;
  });
}
