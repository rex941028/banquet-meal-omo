import { describe, expect, it } from 'vitest';
import type { AdminOrderRow } from '@/lib/data/repo';
import { filterAdminOrders } from '@/lib/orders/filter';

function row(overrides: Partial<AdminOrderRow['order']> & { customerName?: string }): AdminOrderRow {
  const { customerName = '陳小美', ...orderPatch } = overrides;
  return {
    customerName,
    order: {
      id: 'ord-1',
      number: 'BM202612120001',
      memberId: 'mem-1',
      channel: 'online',
      eventId: null,
      fulfillment: 'delivery',
      status: 'paid',
      paymentMethod: 'card',
      subtotal: 1280,
      shippingFee: 180,
      discount: 0,
      pointsUsed: 0,
      total: 1460,
      pickupLocationId: null,
      pickupToken: null,
      pickedUpAt: null,
      shippingAddress: null,
      createdAt: '2026-12-12T02:00:00Z',
      expiresAt: null,
      items: [],
      ...orderPatch,
    },
  };
}

const SAMPLE: AdminOrderRow[] = [
  row({ id: '1', number: 'BM202612120001', channel: 'online', status: 'paid', customerName: '陳小美' }),
  row({ id: '2', number: 'BM202612120002', channel: 'qr', status: 'ready_for_pickup', customerName: '林阿傑' }),
  row({ id: '3', number: 'BM20261212S0003', channel: 'store', status: 'picked_up', customerName: '現場顧客' }),
  row({ id: '4', number: 'BM202612120004', channel: 'qr', status: 'refunded', customerName: '陳小美' }),
];

describe('filterAdminOrders', () => {
  it('returns all rows when no filters are active', () => {
    expect(filterAdminOrders(SAMPLE, {})).toHaveLength(4);
    expect(filterAdminOrders(SAMPLE, { status: '', channel: '', q: '   ' })).toHaveLength(4);
  });

  it('filters by status', () => {
    expect(filterAdminOrders(SAMPLE, { status: 'refunded' }).map((r) => r.order.id)).toEqual(['4']);
  });

  it('filters by channel', () => {
    expect(filterAdminOrders(SAMPLE, { channel: 'qr' }).map((r) => r.order.id)).toEqual(['2', '4']);
  });

  it('matches order number and customer name case-insensitively with trimming', () => {
    expect(filterAdminOrders(SAMPLE, { q: '  bm20261212s0003 ' }).map((r) => r.order.id)).toEqual(['3']);
    expect(filterAdminOrders(SAMPLE, { q: '阿傑' }).map((r) => r.order.id)).toEqual(['2']);
  });

  it('combines status, channel, and keyword filters', () => {
    expect(filterAdminOrders(SAMPLE, { channel: 'qr', status: 'refunded', q: '小美' }).map((r) => r.order.id)).toEqual(['4']);
    expect(filterAdminOrders(SAMPLE, { channel: 'online', status: 'refunded' })).toEqual([]);
  });
});
