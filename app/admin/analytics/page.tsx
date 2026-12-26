import Link from 'next/link';
import { loadReport } from '@/lib/analytics/load';
import { todayAlerts } from '@/lib/analytics/today';
import { ruleInsights } from '@/lib/analytics/insights';
import { tpeDay } from '@/lib/analytics/metrics';
import { Stat } from '@/components/features/analytics/charts';
import { cn } from '@/lib/utils';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

const TONE = {
  danger: 'border-primary-line bg-primary-soft',
  warning: 'border-[#e6c46b] bg-warning-soft',
  info: 'border-border bg-card',
  success: 'border-[#9fd0b6] bg-success-soft',
} as const;
const ICON = { danger: '急', warning: '注意', info: '待辦', success: '良好' } as const;

/** 補充 US-13.4: today's work and alerts (Innovation-Design「即時總覽」). */
export default async function AnalyticsToday() {
  const me = await requireRole(['admin', 'viewer'], '/admin/analytics');
  const { src, report } = await loadReport(7);
  const alerts = todayAlerts(src);
  // 補充 US-14.1 AC-5: large refunds wait here until a second administrator signs them off.
  const toReview = me.role === 'admin' ? (await getRepo().listAuditLog()).filter((e) => e.needsReview && !e.reviewedAt).length : 0;
  if (toReview > 0) {
    alerts.unshift({ key: 'audit-review', tone: 'warning', title: '退款需第二人覆核', detail: '超過 NT$2,000 的退款，請另一位管理者到操作紀錄按「覆核完成」', count: toReview, href: '/admin/audit' });
  }
  const today = report.revenue.daily.at(-1);
  const yesterday = report.revenue.daily.at(-2);
  const insights = ruleInsights(report).slice(0, 3);
  return (
    <>
      <dl data-tour="today-stats" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label={`今天營收（${tpeDay(new Date()).slice(5).replace('-', '/')}）`} value={`NT$ ${(today?.revenue ?? 0).toLocaleString('en-US')}`} hint={`昨天 NT$ ${(yesterday?.revenue ?? 0).toLocaleString('en-US')}`} />
        <Stat label="今天確認的訂單" value={`${today?.orders ?? 0} 筆`} />
        <Stat label="近 7 天營收" value={`NT$ ${report.revenue.total.toLocaleString('en-US')}`} hint={report.revenue.change === null ? undefined : `比前 7 天 ${report.revenue.change >= 0 ? '+' : ''}${Math.round(report.revenue.change * 100)}%`} tone={report.revenue.change === null ? undefined : report.revenue.change >= 0 ? 'up' : 'down'} />
        <Stat label="待處理事項" value={`${alerts.reduce((s, a) => s + a.count, 0)} 件`} />
      </dl>

      <section aria-labelledby="alerts-h" className="flex flex-col gap-2">
        <h2 id="alerts-h" className="text-[17px] font-bold">今天要處理</h2>
        {alerts.length ? (
          <ul className="grid gap-2 md:grid-cols-2">
            {alerts.map((a) => (
              <li key={a.key}>
                <Link href={a.href} className={cn('flex min-h-11 items-start gap-3 rounded-3xl border p-4 hover:shadow-sm', TONE[a.tone])}>
                  <span className="mt-0.5 rounded-full bg-card px-2 py-0.5 text-[12px] font-bold whitespace-nowrap">{ICON[a.tone]}</span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-bold">
                      {a.title} <span className="tabular-nums">{a.count}</span>
                    </span>
                    <span className="text-sm text-muted">{a.detail}</span>
                  </span>
                  <span aria-hidden className="text-muted">›</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-3xl border border-border bg-card p-4 text-sm">今天沒有待處理的事項。</p>
        )}
      </section>

      <section aria-labelledby="insight-h" className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-4">
        <h2 id="insight-h" className="text-[17px] font-bold">近 7 天重點</h2>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-[15px]">
          {insights.map((i) => (
            <li key={i.text}>{i.text}</li>
          ))}
        </ul>
        <Link href="/admin/analytics/reports" className="text-sm font-bold text-primary underline-offset-4 hover:underline">
          看完整銷售報表與 AI 摘要 ›
        </Link>
      </section>
    </>
  );
}
