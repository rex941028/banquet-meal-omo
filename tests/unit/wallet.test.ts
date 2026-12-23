import { beforeEach, describe, expect, it } from 'vitest';
import type { MemberCoupon, Order, RedemptionTicket } from '@/types/domain';
import { canPresent, normalizeTicketCode, passHref, pickupPasses, walletCoupons, walletTab, walletTickets } from '@/lib/wallet/wallet';
import { memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { DEMO_MEMBERS } from '@/lib/data/seed';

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
    const reasons: Record<string, string> = { 'o-used01': '已取貨', 'o-back02': '已取貨，之後辦理退貨', 'o-over03': '超過取貨期限未取', 'o-rfnd04': '訂單已退款', 'o-stale5': '已超過取貨期限' };
    for (const p of passes) {
      expect(canPresent(p.state)).toBe(false);
      expect(p.token).toBeNull();
      expect(p.note).toBe(reasons[p.orderId]);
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

describe('[32.1] redemption tickets (兌換券)', () => {
  const ticket = (id: string, extra: Partial<RedemptionTicket> = {}): RedemptionTicket => ({
    id,
    memberId: 'm1',
    code: `RD00000${id.slice(-1)}`,
    title: id,
    description: '',
    startsAt: h(-10),
    endsAt: h(200),
    status: 'available',
    usedAt: null,
    createdAt: h(-10),
    ...extra,
  });

  it('[32.1][AC-1] tickets sort about to expire, usable, not started, used, expired', () => {
    const rows = walletTickets(
      [ticket('t1', { status: 'used', usedAt: h(-1) }), ticket('t2'), ticket('t3', { endsAt: h(5) }), ticket('t4', { endsAt: h(-1) }), ticket('t5', { startsAt: h(3) })],
      now,
    );
    expect(rows.map((r) => [r.ticket.id, r.state, r.note])).toEqual([
      ['t3', 'expiring', null],
      ['t2', 'valid', null],
      ['t5', 'upcoming', '尚未開始'],
      ['t1', 'used', null],
      ['t4', 'invalid', '已過期'],
    ]);
  });

  it('[32.1][AC-2] only RD + 6 digits is a ticket code; pickup codes are not', () => {
    expect(normalizeTicketCode(' rd123456 ')).toBe('RD123456');
    expect(normalizeTicketCode('123456')).toBeNull();
    expect(normalizeTicketCode('RD12345')).toBeNull();
    expect(normalizeTicketCode(null)).toBeNull();
  });
});

describe('[32.1] demo data driver mirrors redeem_ticket and issue_ticket', () => {
  beforeEach(() => resetMemoryStore());
  const [shopper, staff, admin] = DEMO_MEMBERS;

  it('[32.1][AC-1] the demo member holds three tickets and staff redeem a valid one once', async () => {
    expect((await memoryRepo.listMemberTickets(shopper!.id)).map((t) => t.code).sort()).toEqual(['RD260001', 'RD260002', 'RD260003']);
    expect(await memoryRepo.listMemberTickets(staff!.id)).toEqual([]);
    expect((await memoryRepo.redeemTicket('rd260001', staff!.id, false)).status).toBe('ok');
    expect((await memoryRepo.redeemTicket('RD260001', staff!.id, true)).status).toBe('ok');
    const again = await memoryRepo.redeemTicket('RD260001', staff!.id, true);
    expect(again.status).toBe('already');
    expect(again.status !== 'not_found' && again.ticket.usedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/);
  });

  it('[32.1][AC-2] expired or unknown tickets are refused', async () => {
    expect((await memoryRepo.redeemTicket('RD260003', staff!.id, true)).status).toBe('expired');
    expect((await memoryRepo.redeemTicket('RD999999', staff!.id, true)).status).toBe('not_found');
  });

  it('[32.1][AC-3] customers cannot redeem; only admins hand out tickets, each with its own code', async () => {
    await expect(memoryRepo.redeemTicket('RD260002', shopper!.id, true)).rejects.toThrow('forbidden');
    await expect(memoryRepo.issueTicket({ title: 'x', description: '', endsAt: new Date(Date.now() + 86_400_000).toISOString(), staffId: staff!.id })).rejects.toThrow('forbidden');
    expect(await memoryRepo.issueTicket({ title: '來店禮', description: '', endsAt: new Date(Date.now() - 60_000).toISOString(), staffId: admin!.id })).toMatchObject({ ok: false });
    expect(await memoryRepo.issueTicket({ title: '來店禮', description: '', endsAt: new Date(Date.now() + 86_400_000).toISOString(), phone: '0912345678', staffId: admin!.id })).toEqual({ ok: true, issued: 1 });
    const codes = (await memoryRepo.listMemberTickets(shopper!.id)).map((t) => t.code);
    expect(new Set(codes).size).toBe(4);
  });
});

describe('[32.1] usable / used / void row', () => {
  it('[32.1][AC-1] states fall into three groups, each counted; unknown URL values mean usable', async () => {
    const { countByStatus, statusLabel, statusOf, walletStatus } = await import('@/lib/wallet/wallet');
    expect(['expiring', 'valid', 'upcoming'].map((s) => statusOf(s as never))).toEqual(['usable', 'usable', 'usable']);
    expect(statusOf('used')).toBe('used');
    expect(statusOf('invalid')).toBe('void');
    expect(countByStatus(['valid', 'expiring', 'used', 'invalid', 'invalid'])).toEqual({ usable: 2, used: 1, void: 2 });
    expect(walletStatus('used')).toBe('used');
    expect(walletStatus('nope')).toBe('usable');
    expect(walletStatus(undefined)).toBe('usable');
    expect([statusLabel('pass', 'used'), statusLabel('ticket', 'used'), statusLabel('coupon', 'used'), statusLabel('coupon', 'void')]).toEqual(['已取貨', '已兌換', '已使用', '已失效']);
  });
});
