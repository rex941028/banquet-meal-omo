import type { AnalyticsReport, KpiCard } from '@/types/analytics';
import { pct } from './metrics';

/**
 * 補充 US-13.5: business indicators with a target, sample size and source table,
 * adapted from the Innovation-Design 揪居家「試點指標」. Targets are the team's
 * working assumptions until the banquet hall confirms them (#8).
 */
export const KPI_TARGETS = {
  pickupRate: 0.95,
  overdueRate: 0.05,
  returnRate: 0.03,
  repeatRate: 0.25,
  aov: 1200,
  cancelRate: 0.2,
} as const;

/** Rates on fewer orders than this are shown but never judged. */
export const MIN_SAMPLE = 5;

export function kpiCards(r: AnalyticsReport): KpiCard[] {
  const settled = r.revenue.orders;
  const judge = (n: number, ok: boolean) => (n >= MIN_SAMPLE ? ok : null);
  const money = (v: number) => `NT$ ${v.toLocaleString('en-US')}`;
  return [
    {
      key: 'revenue', group: '結果', label: '期間營收', value: r.revenue.total, display: money(r.revenue.total),
      target: r.revenue.change === null ? '和前一期比較' : `前一期 ${money(r.revenue.previousTotal)}`,
      ok: r.revenue.change === null ? null : r.revenue.change >= 0, n: settled, source: 'orders（已確認入帳）',
    },
    {
      key: 'aov', group: '結果', label: '客單價', value: r.revenue.aov, display: money(r.revenue.aov),
      target: `≥ ${money(KPI_TARGETS.aov)}`, ok: judge(settled, r.revenue.aov >= KPI_TARGETS.aov), n: settled, source: 'orders.total',
    },
    {
      key: 'repeat', group: '結果', label: '回購率', value: r.customers.repeatRate, display: pct(r.customers.repeatRate),
      target: `≥ ${pct(KPI_TARGETS.repeatRate)}`, ok: judge(r.customers.active, r.customers.repeatRate >= KPI_TARGETS.repeatRate),
      n: r.customers.active, source: 'orders.member_id',
    },
    {
      key: 'pickup', group: '品質', label: '準時取貨率', value: r.ops.pickupRate, display: pct(r.ops.pickupRate),
      target: `≥ ${pct(KPI_TARGETS.pickupRate)}`, ok: judge(settled, r.ops.pickupRate >= KPI_TARGETS.pickupRate), n: settled, source: 'orders.status、picked_up_at',
    },
    {
      key: 'overdue', group: '品質', label: '逾期未取率', value: r.ops.overdueRate, display: pct(r.ops.overdueRate),
      target: `≤ ${pct(KPI_TARGETS.overdueRate)}`, ok: judge(settled, r.ops.overdueRate <= KPI_TARGETS.overdueRate), n: settled, source: 'orders.pickup_due_at',
    },
    {
      key: 'return', group: '品質', label: '退貨率', value: r.ops.returnRate, display: pct(r.ops.returnRate),
      target: `≤ ${pct(KPI_TARGETS.returnRate)}`, ok: judge(settled, r.ops.returnRate <= KPI_TARGETS.returnRate), n: settled, source: 'order_returns',
    },
    {
      key: 'cancel', group: '品質', label: '未轉帳取消率', value: r.ops.cancelRate, display: pct(r.ops.cancelRate),
      target: `≤ ${pct(KPI_TARGETS.cancelRate)}`, ok: judge(r.ops.placed, r.ops.cancelRate <= KPI_TARGETS.cancelRate), n: r.ops.placed, source: 'orders.status = cancelled',
    },
    {
      key: 'orders', group: '活動', label: '下單數', value: r.ops.placed, display: `${r.ops.placed} 筆`, target: '只觀察，不設目標', ok: null, n: r.ops.placed, source: 'orders',
    },
    {
      key: 'new', group: '活動', label: '新客', value: r.customers.newCustomers, display: `${r.customers.newCustomers} 位`, target: '只觀察，不設目標', ok: null, n: r.customers.active, source: 'orders.member_id（第一次付款）',
    },
    {
      key: 'points', group: '活動', label: '點數發放／折抵', value: r.ops.pointsIssued, display: `${r.ops.pointsIssued}／${r.ops.pointsRedeemed} 點`, target: '只觀察，不設目標', ok: null, n: r.ops.pointsIssued + r.ops.pointsRedeemed, source: 'point_ledger',
    },
  ];
}
