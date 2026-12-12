import type { AdminOrderRow } from '@/lib/data/repo';
import { lotExpiryStatus } from '@/lib/inventory/expiry';
import { CHANNEL_LABEL, STATUS_LABEL } from '@/lib/orders/status';
import { formatDateTime } from '@/lib/utils';
import type { InventoryLot } from '@/types/domain';

const FORMULA_PREFIX = /^[=+\-@\t\r]/;
const NEEDS_QUOTING = /[",\r\n]/;

/**
 * RFC 4180 CSV cell escaping with Excel formula-injection neutralization.
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  let mustQuote = NEEDS_QUOTING.test(text);
  if (FORMULA_PREFIX.test(text)) {
    text = `'${text}`;
    mustQuote = true;
  }
  if (mustQuote) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

function toCsvLines(headers: readonly string[], rows: readonly (readonly (string | number | null | undefined)[])[]): string {
  const all = [headers, ...rows].map((cols) => cols.map(escapeCsvCell).join(','));
  return `\uFEFF${all.join('\r\n')}`;
}

export function buildOrdersCsv(rows: readonly AdminOrderRow[]): string {
  const headers = [
    '訂單編號',
    '下單時間',
    '來源通路',
    '履約方式',
    '訂單狀態',
    '顧客名稱',
    '商品明細',
    '小計',
    '運費',
    '宴席折扣',
    '點數折抵',
    '實付金額',
  ];
  const body = rows.map(({ order, customerName }) => [
    order.number,
    formatDateTime(order.createdAt),
    CHANNEL_LABEL[order.channel],
    order.fulfillment === 'pickup' ? '會館門市自取' : '冷凍宅配',
    STATUS_LABEL[order.status],
    customerName,
    order.items.map((i) => `${i.name} × ${i.qty}`).join(' / '),
    order.subtotal,
    order.shippingFee,
    order.discount,
    order.pointsUsed,
    order.total,
  ]);
  return toCsvLines(headers, body);
}

export function buildInventoryCsv(
  lots: readonly (InventoryLot & { productName: string; locationName: string })[],
  now = new Date(),
): string {
  const headers = ['商品名稱', '儲位', '批號', '有效日期', '效期狀態', '剩餘數量'];
  const body = lots.map((lot) => {
    const expiry = lotExpiryStatus(lot.expiresOn, now);
    const expiryLabel =
      expiry.status === 'expired'
        ? '已過期'
        : expiry.status === 'expiring_soon'
          ? `即將到期（剩 ${expiry.daysLeft} 天）`
          : '正常';
    return [lot.productName, lot.locationName, lot.lotNo, lot.expiresOn, expiryLabel, lot.qty];
  });
  return toCsvLines(headers, body);
}
