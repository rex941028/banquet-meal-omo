import { NextResponse } from 'next/server';
import { loadReport } from '@/lib/analytics/load';
import { parseRange, RANGE_ERROR } from '@/lib/analytics/metrics';
import { kpiCards } from '@/lib/analytics/kpis';
import { todayAlerts } from '@/lib/analytics/today';
import { apiAuthorized } from '@/lib/analytics/api-auth';

export const dynamic = 'force-dynamic';

const SECTIONS = ['report', 'kpi', 'today', 'daily'] as const;

/**
 * 補充 US-13.8: read-only statistics for outside tools (Power BI, Looker Studio, Google Sheets).
 * `Authorization: Bearer $ANALYTICS_API_TOKEN`. Aggregates only: no member names, phones or
 * order numbers. Reads with the service role because callers have no admin session.
 *   GET /api/analytics/v1?days=7|30|90 (or from=YYYY-MM-DD&to=YYYY-MM-DD)&section=report|kpi|today|daily
 */
export async function GET(req: Request) {
  if (!apiAuthorized(req.headers.get('authorization'), process.env.ANALYTICS_API_TOKEN)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const url = new URL(req.url);
  const parsed = parseRange(Object.fromEntries(url.searchParams));
  if (!parsed.range) return NextResponse.json({ error: parsed.error, message: RANGE_ERROR[parsed.error] }, { status: 400 });
  const raw = url.searchParams.get('section') ?? 'report';
  const section = (SECTIONS as readonly string[]).includes(raw) ? (raw as (typeof SECTIONS)[number]) : 'report';
  const { src, report } = await loadReport(parsed.range, { asService: true });
  const meta = { version: 1, generatedAt: new Date().toISOString(), days: report.days, from: report.from, to: report.to, sample: report.sample };
  const body =
    section === 'kpi'
      ? { ...meta, kpis: kpiCards(report) }
      : section === 'today'
        ? { ...meta, alerts: todayAlerts(src) }
        : section === 'daily'
          ? { ...meta, daily: report.revenue.daily }
          : { ...meta, report };
  return NextResponse.json(body, { headers: { 'Cache-Control': 'no-store' } });
}
