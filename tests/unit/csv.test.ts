import { describe, expect, it } from 'vitest';
import { buildInventoryCsv, buildOrdersCsv, escapeCsvCell } from '@/lib/orders/csv';
import type { AdminOrderRow } from '@/lib/data/repo';

describe('escapeCsvCell', () => {
  it('quotes cells containing commas, quotes, or newlines', () => {
    expect(escapeCsvCell('陳小美')).toBe('陳小美');
    expect(escapeCsvCell('佛跳牆, 紅蟳米糕')).toBe('"佛跳牆, 紅蟳米糕"');
    expect(escapeCsvCell('說"好吃"')).toBe('"說""好吃"""');
    expect(escapeCsvCell('第一行\n第二行')).toBe('"第一行\n第二行"');
  });

  it('neutralizes Excel formula injection prefixes (=, +, -, @, tab, CR)', () => {
    expect(escapeCsvCell('=SUM(A1:A5)')).toBe('"\'=SUM(A1:A5)"');
    expect(escapeCsvCell('+1+1')).toBe('"\'+1+1"');
    expect(escapeCsvCell('-cmd')).toBe('"\'-cmd"');
    expect(escapeCsvCell('@evil')).toBe('"\'@evil"');
    expect(escapeCsvCell('\t123')).toBe('"\'\t123"');
  });
});

describe('buildOrdersCsv', () => {
  it('prepends UTF-8 BOM and formats order rows accurately', () => {
    const rows: AdminOrderRow[] = [
      {
        customerName: '=EVIL',
        order: {
          id: 'o1',
          number: 'BM202612120001',
          memberId: 'm1',
          channel: 'qr',
          eventId: 'ajie-xiaowen',
          fulfillment: 'pickup',
          status: 'picked_up',
          paymentMethod: 'card',
          subtotal: 1280,
          shippingFee: 0,
          discount: 100,
          pointsUsed: 50,
          total: 1130,
          pickupLocationId: 'st-hall',
          pickupToken: 'ABC123',
          pickedUpAt: '2026-12-12T05:00:00Z',
          shippingAddress: null,
          createdAt: '2026-12-12T04:00:00Z',
          expiresAt: null,
          items: [{ productId: 'p1', name: '佛跳牆', qty: 1, unitPrice: 1280 }],
        },
      },
    ];
    const csv = buildOrdersCsv(rows);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toContain('訂單編號');
    expect(lines[1]).toContain('BM202612120001');
    expect(lines[1]).toContain('喜宴 QR');
    expect(lines[1]).toContain('"\'=EVIL"');
    expect(lines[1]).toContain('佛跳牆 × 1');
    expect(lines[1]).toContain('1130');
  });
});

describe('buildInventoryCsv', () => {
  it('prepends UTF-8 BOM and outputs lot expiry status in Chinese', () => {
    const csv = buildInventoryCsv(
      [
        {
          id: 'lot-20',
          productId: 'p1',
          locationId: 'st-hall',
          lotNo: 'WGJ-EXP',
          expiresOn: '2026-12-20',
          qty: 2,
          productName: '人蔘烏骨雞湯',
          locationName: '會館門市冷凍櫃',
        },
      ],
      new Date('2026-12-12T04:00:00Z'),
    );
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('WGJ-EXP');
    expect(csv).toContain('人蔘烏骨雞湯');
    expect(csv).toContain('即將到期');
  });
});
