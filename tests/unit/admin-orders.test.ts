import { describe, expect, it } from 'vitest';
import type { AdminOrderRow } from '@/lib/data/repo';
import type { Order } from '@/types/domain';
import { filterOrders, filtersQuery, parseOrderFilters } from '@/lib/orders/admin-filter';
import { csvCell, ordersToCsv } from '@/lib/orders/csv';

const order = (o: Partial<Order>): Order => ({
  id: 'o1', number: 'BM202612190001', memberId: 'm1', status: 'pending_payment', paymentMethod: 'transfer',
  subtotal: 1280, pointsUsed: 0, total: 1280, pickupLocationId: null, pickupToken: null, pickedUpAt: null,
  createdAt: '2026-12-19T02:00:00Z', expiresAt: null, items: [{ productId: 'p1', name: '佛跳牆', qty: 1, unitPrice: 1280 }], ...o,
} as Order);

const rows: AdminOrderRow[] = [
  { order: order({}), customerName: '陳小美' },
  { order: order({ id: 'o2', number: 'BM202612180007', status: 'picked_up', createdAt: '2026-12-17T17:30:00Z', items: [{ productId: 'p2', name: '紅燒蹄膀', qty: 2, unitPrice: 680 }] }), customerName: '王大明' },
];

describe('[11.9] back-office order filters', () => {
  it('[11.9][AC-2] drops unknown statuses and malformed dates', () => {
    expect(parseOrderFilters({ status: 'shipped', from: '12/19', to: '2026-12-19', q: '  佛  ' })).toEqual({ q: '佛', status: '', from: '', to: '2026-12-19' });
  });
  it('[11.9][AC-1] matches order number, member name or item name', () => {
    const f = parseOrderFilters({});
    expect(filterOrders(rows, { ...f, q: '0007' }).map((r) => r.order.id)).toEqual(['o2']);
    expect(filterOrders(rows, { ...f, q: '小美' }).map((r) => r.order.id)).toEqual(['o1']);
    expect(filterOrders(rows, { ...f, q: '蹄膀' }).map((r) => r.order.id)).toEqual(['o2']);
  });
  it('[11.9][AC-1] compares dates by the Taipei calendar day, both ends inclusive', () => {
    // 2026-12-17T17:30Z is 12/18 01:30 in Taipei.
    const f = parseOrderFilters({ from: '2026-12-18', to: '2026-12-18' });
    expect(filterOrders(rows, f).map((r) => r.order.id)).toEqual(['o2']);
  });
  it('[11.9][AC-1] filters by status and keeps only set fields in the export query', () => {
    const f = parseOrderFilters({ status: 'picked_up' });
    expect(filterOrders(rows, f)).toHaveLength(1);
    expect(filtersQuery(f)).toBe('?status=picked_up');
    expect(filtersQuery(parseOrderFilters({}))).toBe('');
  });
});

describe('[11.9] order CSV export', () => {
  it('[11.9][AC-3] quotes commas, quotes and newlines', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell(1280)).toBe('1280');
  });
  it('[11.9][AC-3] neutralises cells that a spreadsheet would run as a formula', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
  });
  it('[11.9][AC-3] writes a BOM, a header and one integer-amount row per order', () => {
    const csv = ordersToCsv(rows);
    expect(csv.startsWith('\uFEFF訂單編號,')).toBe(true);
    const lines = csv.trim().split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[2]).toContain('紅燒蹄膀×2');
    expect(lines[2]).toContain(',已取貨,');
  });
  it('[11.9][AC-3] the amounts of a discounted order add up: subtotal - discount - points = amount due', () => {
    const paid = order({ subtotal: 2000, promotionDiscount: 150, addonDiscount: 121, discount: 100, pointsUsed: 29, total: 1600 });
    const [header, line] = ordersToCsv([{ order: paid, customerName: '陳小美' }]).slice(1).trim().split('\r\n').map((l) => l.split(','));
    const amount = (name: string) => Number(line![header!.indexOf(name)]);
    expect(amount('折扣')).toBe(371);
    expect(amount('小計') - amount('折扣') - amount('點數折抵')).toBe(amount('應付金額'));
  });
});
