import 'server-only';
import { getRepo } from '@/lib/data';
import type { AnalyticsDays, AnalyticsSource, ReportRange } from '@/types/analytics';
import { computeReport, daysBetween, tpeDay } from './metrics';

/** A year back: enough for the previous period and to tell new customers from returning ones. */
export const LOOKBACK_DAYS = 365;
const DAY_MS = 86_400_000;

export async function loadSource(opts?: { asService?: boolean; from?: string; days?: number }): Promise<AnalyticsSource> {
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
