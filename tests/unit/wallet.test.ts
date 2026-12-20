import { describe, expect, it } from 'vitest';
import type { MemberCoupon, Order } from '@/types/domain';
import { canPresent, passHref, pickupPasses, walletCoupons, walletTab } from '@/lib/wallet/wallet';

const now = new Date('2026-12-21T04:00:00Z');
const h = (hours: number) => new Date(now.getTime() + hours * 3_600_000).toISOString();

const order = (id: string, status: Order['status'], extra: Partial<Order> = {}): Order =>
  ({
    id,
    number: `BM-${id}`,
    memberId: 'm1',
    status,
    pickupToken: status === 'pending_payment' || status === 'cancelled' ? null : `1234${id.slice(-2)}`,
    pickupDueAt: h(72),
    pickedUpAt: null,
    preorder: null,
    items: [{ productId: 'p', name: '佛跳牆', qty: 2, unitPrice: 100 }],
    ...extra,
  }) as unknown as Order;

const coupon = (id: string, extra: Partial<MemberCoupon> = {}, c: Partial<MemberCoupon['coupon']> = {}): MemberCoupon =>
  ({
    id,
    memberId: 'm1',
    status: 'available',
    orderId: null,
    grantedAt: h(-100),
    usedAt: null,
    coupon: { id: `c-${id}`, code: id, title: id, kind: 'amount', value: 100, maxDiscount: null, minSubtotal: 0, category: null, startsAt: h(-100), endsAt: h(500), isActive: true, ...c },
    ...extra,
  }) as MemberCoupon;

describe('[32.1] ticket wallet', () => {
  it('[32.1][AC-1] pickup passes sort about-to-expire first, then usable, then used, then lapsed', () => {
    const passes = pickupPasses(
      [
        order('o-used01', 'picked_up', { pickedUpAt: h(-5) }),
        order('o-late02', 'ready_for_pickup', { pickupDueAt: h(100) }),
        order('o-soon03', 'ready_for_pickup', { pickupDueAt: h(20) }),
        order('o-over04', 'overdue', { pickupDueAt: h(-30) }),
        order('o-mid005', 'ready_for_pickup', { pickupDueAt: h(60) }),
        order('o-wait06', 'pending_payment'),
        order('o-cncl07', 'cancelled'),
      ],
      now,
    );
    expect(passes.map((p) => [p.orderId, p.state])).toEqual([
      ['o-soon03', 'expiring'],
      ['o-mid005', 'valid'],
      ['o-late02', 'valid'],
      ['o-used01', 'used'],
      ['o-over04', 'invalid'],
    ]);
    expect(passes[0]).toMatchObject({ token: '123403', items: '佛跳牆 × 2' });
    // Each pass carries its own order's code, so every QR is unique.
    expect(new Set(passes.filter((p) => p.token).map((p) => p.token)).size).toBe(3);
  });

  it('[32.1][AC-1] coupons sort the same way and the tab name falls back to 憑證', () => {
    const rows = walletCoupons([coupon('late'), coupon('used', { status: 'used', usedAt: h(-2) }), coupon('soon', {}, { endsAt: h(10) })], now);
    expect(rows.map((r) => [r.coupon.id, r.state])).toEqual([
      ['soon', 'expiring'],
      ['late', 'valid'],
      ['used', 'used'],
    ]);
    expect(walletTab('coupon')).toBe('coupon');
    expect(walletTab('redeem')).toBe('redeem');
    expect(walletTab('<script>')).toBe('pass');
    expect(walletTab(undefined)).toBe('pass');
  });

  it('[32.1][AC-2] used or lapsed tickets keep no code and say why', () => {
    const passes = pickupPasses(
      [
        order('o-used01', 'picked_up', { pickedUpAt: h(-5) }),
        order('o-back02', 'returned', { pickedUpAt: h(-50) }),
        order('o-over03', 'overdue'),
        order('o-rfnd04', 'refunded'),
        // Past its deadline but the daily job has not marked it overdue yet.
        order('o-stale5', 'ready_for_pickup', { pickupDueAt: h(-1) }),
      ],
      now,
    );
    for (const p of passes) {
      expect(canPresent(p.state)).toBe(false);
      expect(p.token).toBeNull();
      expect(p.note).toBeTruthy();
    }
    expect(passes.find((p) => p.orderId === 'o-used01')).toMatchObject({ state: 'used', usedAt: h(-5), note: '已取貨' });
    expect(passes.find((p) => p.orderId === 'o-stale5')).toMatchObject({ state: 'invalid', note: '已超過取貨期限' });

    const rows = walletCoupons([coupon('old', {}, { endsAt: h(-1) }), coupon('off', {}, { isActive: false }), coupon('later', {}, { startsAt: h(5) })], now);
    expect(rows.map((r) => [r.coupon.id, r.state, r.note])).toEqual([
      ['later', 'upcoming', '尚未開始'],
      ['old', 'invalid', '已過期'],
      ['off', 'invalid', '已停用'],
    ]);
    expect(rows.every((r) => !canPresent(r.state))).toBe(true);
    expect(pickupPasses([], now)).toEqual([]);
    expect(walletCoupons([], now)).toEqual([]);
  });

  it('[32.1][AC-3] other pages link to the pass in the wallet instead of drawing a QR', () => {
    expect(passHref('o1')).toBe('/account/wallet?tab=pass&show=o1#pass-o1');
  });
});
