import { requireRole } from '@/lib/auth/session';
import { loadReport } from '@/lib/analytics/load';
import { kpiCards, MIN_SAMPLE } from '@/lib/analytics/kpis';
import { parseDays } from '@/lib/analytics/metrics';
import { PeriodSwitch } from '@/components/features/analytics/tabs';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';

/** 補充 US-13.5: indicators with target, sample size and source table (Innovation-Design「試點指標」). */
export default async function AnalyticsKpi({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireRole(['admin', 'viewer'], '/admin/analytics/kpi');
  const days = parseDays((await searchParams).days);
  const { report } = await loadReport(days);
  const cards = kpiCards(report);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PeriodSwitch days={days} base="/admin/analytics/kpi" />
        <p className="text-sm text-muted">樣本少於 {MIN_SAMPLE} 筆的比例只顯示、不判斷達標。目標是團隊暫定值，等會館確認（#8）。</p>
      </div>
      {(['結果', '品質', '活動'] as const).map((g) => (
        <section key={g} aria-labelledby={`kpi-${g}`} className="flex flex-col gap-2">
          <h2 id={`kpi-${g}`} className="text-[17px] font-bold">
            {g}指標
          </h2>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {cards
              .filter((c) => c.group === g)
              .map((c) => (
                <li key={c.key} className={cn('flex flex-col gap-1 rounded-3xl border bg-card p-4', c.ok === false ? 'border-primary-line' : 'border-border')}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm text-muted">{c.label}</span>
                    {c.ok === null ? <Badge>觀察</Badge> : c.ok ? <Badge tone="success">✓ 達標</Badge> : <Badge tone="danger">✕ 未達標</Badge>}
                  </div>
                  <span className="font-serif text-2xl text-primary tabular-nums">{c.display}</span>
                  <span className="text-[13px]">目標：{c.target}</span>
                  <span className="text-[13px] text-muted">
                    n = {c.n}・來源 <code className="font-mono">{c.source}</code>
                  </span>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </>
  );
}
