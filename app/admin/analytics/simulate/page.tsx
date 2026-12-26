import { requireRole } from '@/lib/auth/session';
import { loadReport } from '@/lib/analytics/load';
import { baseFromActuals } from '@/lib/analytics/simulate';
import { Simulator } from '@/components/features/analytics/simulator';

export const dynamic = 'force-dynamic';

/** 補充 US-13.6: 保守／基準／樂觀 what-if (Innovation-Design「門市營運」and「投資效益」). */
export default async function AnalyticsSimulate() {
  await requireRole(['admin', 'viewer'], '/admin/analytics/simulate');
  const { report } = await loadReport(30);
  const actual = { orders: report.revenue.orders, days: 30, aov: report.revenue.aov, overdueRate: report.ops.overdueRate };
  return <Simulator base={baseFromActuals(actual)} fromActuals={actual.orders >= 5} />;
}
