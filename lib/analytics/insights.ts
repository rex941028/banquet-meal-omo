import type { AnalyticsReport, Insight } from '@/types/analytics';
import { KPI_TARGETS, MIN_SAMPLE } from './kpis';
import { pct } from './metrics';

/**
 * 補充 US-13.7 Tier 0: plain rules that turn the report into advice. Always available
 * and free; the Gemini summary builds on these and falls back to them. Pure.
 */
export function ruleInsights(r: AnalyticsReport): Insight[] {
  const out: Insight[] = [];
  const n = r.revenue.orders;
  if (n === 0) return [{ tone: 'info', text: `近 ${r.days} 天還沒有確認入帳的訂單，先確認轉帳對帳流程有在跑。` }];

  if (r.revenue.change !== null) {
    const c = r.revenue.change;
    if (c <= -0.15) out.push({ tone: 'danger', text: `營收比前 ${r.days} 天少了 ${pct(-c)}，看看熱銷品是否缺貨，或安排節慶檔期促銷。` });
    else if (c >= 0.15) out.push({ tone: 'success', text: `營收比前 ${r.days} 天成長 ${pct(c)}，記得檢查熱銷品的庫存跟得上。` });
  }

  const top = r.top[0];
  if (top) {
    const share = r.revenue.total > 0 ? top.revenue / r.revenue.total : 0;
    out.push({
      tone: share >= 0.35 ? 'warning' : 'info',
      text: share >= 0.35
        ? `「${top.name}」占營收 ${pct(share)}，太依賴單一商品；可以推出搭配組合帶動其他菜色。`
        : `最熱銷是「${top.name}」（${top.qty} 份），適合放在首頁第一個位置。`,
    });
  }

  if (r.customers.active >= MIN_SAMPLE && r.customers.repeatRate < KPI_TARGETS.repeatRate) {
    out.push({ tone: 'warning', text: `回購率 ${pct(r.customers.repeatRate)}，低於目標 ${pct(KPI_TARGETS.repeatRate)}；可在取貨時提醒點數餘額，或寄送到期前提醒。` });
  }
  if (n >= MIN_SAMPLE && r.ops.overdueRate > KPI_TARGETS.overdueRate) {
    out.push({ tone: 'danger', text: `逾期未取 ${pct(r.ops.overdueRate)}，冷凍品會報廢；建議取貨前一天加打電話提醒。` });
  }
  if (n >= MIN_SAMPLE && r.ops.returnRate > KPI_TARGETS.returnRate) {
    out.push({ tone: 'warning', text: `退貨率 ${pct(r.ops.returnRate)}，到門市「退貨」頁看原因，常見原因要回饋給代工廠。` });
  }
  if (r.inventory.expiring.length) {
    const soon = r.inventory.expiring.filter((l) => l.daysLeft <= 14).length;
    if (soon) out.push({ tone: 'warning', text: `${soon} 個批號 14 天內到期，可以做即期優惠或改為門市試吃。` });
  }
  if (r.inventory.slow.length) {
    out.push({ tone: 'info', text: `滯銷：${r.inventory.slow.slice(0, 3).map((s) => `「${s.name}」`).join('')}有庫存但幾乎沒賣，考慮調整照片、價格或下架。` });
  }
  if (r.ops.refundsOpen) {
    out.push({ tone: 'danger', text: `還有 ${r.ops.refundsOpen} 筆退款（NT$ ${r.ops.refundsOpenAmount.toLocaleString('en-US')}）沒退，要在 15 天內完成。` });
  }
  return out.length ? out : [{ tone: 'success', text: '各項指標都在目標內，維持目前的作法。' }];
}

/** Aggregates only: no names, phones, order numbers or chat text ever leave the server. */
export function promptFacts(r: AnalyticsReport): Record<string, unknown> {
  return {
    期間天數: r.days,
    營收: r.revenue.total,
    前一期營收: r.revenue.previousTotal,
    訂單數: r.revenue.orders,
    客單價: r.revenue.aov,
    熱銷前五: r.top.slice(0, 5).map((t) => ({ 菜名: t.name, 份數: t.qty, 營收: t.revenue })),
    分類占比: r.categories.map((c) => ({ 分類: c.category, 占比: pct(c.share) })),
    活躍會員: r.customers.active,
    新客: r.customers.newCustomers,
    回購率: pct(r.customers.repeatRate),
    取貨率: pct(r.ops.pickupRate),
    逾期率: pct(r.ops.overdueRate),
    退貨率: pct(r.ops.returnRate),
    取消率: pct(r.ops.cancelRate),
    點數發放: r.ops.pointsIssued,
    點數折抵: r.ops.pointsRedeemed,
    即期批號數: r.inventory.expiring.length,
    滯銷品: r.inventory.slow.map((s) => s.name),
  };
}
