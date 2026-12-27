import type { AdminOrderRow } from '@/lib/data/repo';
import { STATUS_LABEL } from '@/lib/orders/status';
import { formatDateTime } from '@/lib/utils';

/** RFC 4180 cell: quote when needed, double inner quotes; neutralise spreadsheet formulas. */
export function csvCell(value: string | number): string {
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s) && typeof value === 'string') s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const ORDER_CSV_HEADER = ['訂單編號', '下單時間', '會員', '品項', '小計', '折扣', '點數折抵', '應付金額', '狀態', '取貨時間'];

/** One row per order. Amounts stay integers (domain rule: money is integer NT$). */
export function ordersToCsv(rows: AdminOrderRow[]): string {
  const lines = rows.map(({ order, customerName }) =>
    [
      order.number,
      formatDateTime(order.createdAt),
      customerName,
      order.items.map((i) => `${i.name}×${i.qty}`).join('、'),
      order.subtotal,
      order.promotionDiscount + order.addonDiscount + order.discount, // promotion, add-on prices and coupon
      order.pointsUsed,
      order.total,
      STATUS_LABEL[order.status],
      order.pickedUpAt ? formatDateTime(order.pickedUpAt) : '',
    ]
      .map(csvCell)
      .join(','),
  );
  // BOM so Excel on Windows opens the Chinese text as UTF-8.
  return '\uFEFF' + [ORDER_CSV_HEADER.join(','), ...lines].join('\r\n') + '\r\n';
}
