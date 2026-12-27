import type { AnalyticsReport } from '@/types/analytics';
import { csvCell } from '@/lib/orders/csv';
import { pct } from './metrics';

export const CSV_SECTIONS = ['daily', 'products', 'categories', 'inventory', 'summary'] as const;
export type CsvSection = (typeof CSV_SECTIONS)[number];

export function parseSection(raw: string | null): CsvSection {
  return (CSV_SECTIONS as readonly string[]).includes(raw ?? '') ? (raw as CsvSection) : 'summary';
}

function table(header: string[], rows: (string | number)[][]): string {
  // BOM so Excel on Windows opens the Chinese text as UTF-8 (same as the order export).
  return '\uFEFF' + [header.join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\r\n') + '\r\n';
}

/** 補充 US-13.1 AC-3: each report block downloads as its own CSV; money stays integer NT$. */
export function reportToCsv(r: AnalyticsReport, section: CsvSection): string {
  switch (section) {
    case 'daily':
      return table(['日期', '營收', '訂單數'], r.revenue.daily.map((d) => [d.day, d.revenue, d.orders]));
    case 'products':
      return table(
        ['排名', '商品', '分類', '份數', '訂單數', '營收'],
        r.products.map((t, i) => [i + 1, t.name, t.category, t.qty, t.orders, t.revenue]),
      );
    case 'categories':
      return table(['分類', '份數', '訂單數', '營收', '占比'], r.categories.map((c) => [c.category, c.qty, c.orders, c.revenue, pct(c.share)]));
    case 'inventory':
      return table(
        ['類型', '商品', '批號', '到期日', '剩餘天數', '數量', '期間售出'],
        [
          ...r.inventory.expiring.map((l) => ['即期', l.productName, l.lotNo, l.expiresOn, l.daysLeft, l.qty, ''] as (string | number)[]),
          ...r.inventory.slow.map((s) => ['滯銷', s.name, '', '', '', s.onHand, s.soldQty] as (string | number)[]),
        ],
      );
    case 'summary':
      return table(
        ['指標', '數值'],
        [
          ['期間', `${r.from}～${r.to}`],
          ['商品金額（扣退貨退款）', r.revenue.itemsValue],
          ['活動折扣', r.revenue.promotionDeducted],
          ['加購折扣', r.revenue.addonDeducted],
          ['優惠券折抵', r.revenue.couponDeducted],
          ['點數折抵', r.revenue.pointsDeducted],
          ['營收（實收）', r.revenue.total],
          ['前一期營收', r.revenue.previousTotal],
          ['訂單數', r.revenue.orders],
          ['客單價', r.revenue.aov],
          ['活躍會員', r.customers.active],
          ['新客', r.customers.newCustomers],
          ['回購率', pct(r.customers.repeatRate)],
          ['取貨率', pct(r.ops.pickupRate)],
          ['逾期率', pct(r.ops.overdueRate)],
          ['退貨率', pct(r.ops.returnRate)],
          ['取消率', pct(r.ops.cancelRate)],
          ['點數發放', r.ops.pointsIssued],
          ['點數折抵', r.ops.pointsRedeemed],
          ['點數到期', r.ops.pointsExpired],
          ['未完成退款', r.ops.refundsOpen],
          ['未完成退款金額', r.ops.refundsOpenAmount],
          ['示範資料', r.sample ? '是' : '否'],
        ],
      );
  }
}
