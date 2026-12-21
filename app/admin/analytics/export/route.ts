import { requireRole } from '@/lib/auth/session';
import { loadReport } from '@/lib/analytics/load';
import { parseRange, RANGE_ERROR, tpeDay } from '@/lib/analytics/metrics';
import { parseSection, reportToCsv } from '@/lib/analytics/csv';

/** 補充 US-13.1 AC-3: one CSV per report block. Administrators only, same as the page. */
export async function GET(request: Request) {
  await requireRole(['admin'], '/admin/analytics/reports');
  const url = new URL(request.url);
  const parsed = parseRange(Object.fromEntries(url.searchParams));
  if (!parsed.range) return new Response(RANGE_ERROR[parsed.error], { status: 400, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  const section = parseSection(url.searchParams.get('section'));
  const { report } = await loadReport(parsed.range);
  const days = report.preset ? `${report.preset}d` : `${report.from}_${report.to}`;
  return new Response(reportToCsv(report, section), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="analytics-${section}-${days}-${tpeDay(new Date())}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
