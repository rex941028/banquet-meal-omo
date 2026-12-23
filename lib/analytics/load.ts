import 'server-only';
import { getRepo } from '@/lib/data';
import { getSession } from '@/lib/auth/session';
import type { AnalyticsDays, AnalyticsSource, ReportRange } from '@/types/analytics';
import { computeReport, daysBetween, tpeDay } from './metrics';

/** A year back: enough for the previous period and to tell new customers from returning ones. */
export const LOOKBACK_DAYS = 365;
const DAY_MS = 86_400_000;

export async function loadSource(opts?: { asService?: boolean; from?: string; days?: number }): Promise<AnalyticsSource> {
  // 補充 US-14.4: report viewers have no row access of their own; the admin layout already let them in.
  // Outside a request (tests, jobs) there is no session to ask.
  if (!opts?.asService && (await getSession().catch(() => null))?.role === 'viewer') opts = { ...opts, asService: true };
  // Reach back far enough for the range, the same-length period before it, and a year of history.
  const extra = opts?.from ? daysBetween(opts.from, tpeDay(new Date())) + (opts.days ?? 0) : 0;
  const since = new Date(Date.now() - Math.max(LOOKBACK_DAYS, extra + 1) * DAY_MS).toISOString();
  return getRepo().getAnalyticsSource(since, opts);
}

export async function loadReport(period: AnalyticsDays | ReportRange, opts?: { asService?: boolean }) {
  const range = typeof period === 'number' ? null : period;
  const src = await loadSource({ ...opts, from: range?.from, days: range?.days });
  return { src, report: computeReport(src, period) };
}
