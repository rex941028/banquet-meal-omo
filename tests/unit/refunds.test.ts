import { beforeEach, describe, expect, it } from 'vitest';
import { isRefundLate, moneyShare, refundDueAt, withdrawalNotice } from '@/lib/refunds/rules';
import { creditsToRemind } from '@/lib/points/rules';
import { memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { DEMO_MEMBERS, STORE_ID } from '@/lib/data/seed';

const shopper = DEMO_MEMBERS[0]!;
const staff = DEMO_MEMBERS[1]!;
const DAY = 24 * 60 * 60_000;

describe('refund rules (CPA art. 19-2)', () => {
  it('[31.4][AC-4] the paid share is rounded down and partial refunds add up to the total', () => {
    expect(moneyShare(1740, 1860, 580)).toBe(542);
    expect(moneyShare(1740, 1860, 1860) - moneyShare(1740, 1860, 580)).toBe(1198);
    expect(moneyShare(1740, 1860, 9999)).toBe(1740);
    expect(moneyShare(100, 0, 50)).toBe(0);
  });

  it('[31.4][AC-4] a refund is due 15 days later and is late only while unpaid', () => {
    const from = new Date('2026-12-19T01:00:00.000Z');
    const dueAt = refundDueAt(from).toISOString();
    expect(dueAt).toBe('2027-01-03T01:00:00.000Z');
    expect(isRefundLate({ dueAt, refundedAt: null }, new Date('2027-01-03T02:00:00.000Z'))).toBe(true);
    expect(isRefundLate({ dueAt, refundedAt: '2027-01-02T00:00:00.000Z' }, new Date('2027-01-04T00:00:00.000Z'))).toBe(false);
  });

  it('[31.2][AC-4] frozen food states before checkout that the 7-day withdrawal right does not apply', () => {
    expect(withdrawalNotice('frozen')).toContain('不適用 7 天鑑賞期');
    expect(withdrawalNotice('ambient')).toContain('7 天內可退貨');
    expect(withdrawalNotice('goods')).toContain('完好');
  });

  it('[US-04.3][AC-4] only credits with points left that expire within 30 days are reminded', () => {
    const now = new Date('2026-12-19T00:00:00.000Z');
    const at = (days: number) => new Date(now.getTime() + days * DAY).toISOString();
    const credits = [
      { id: 'soon', remaining: 10, expiresAt: at(10), createdAt: at(-355) },
      { id: 'edge', remaining: 10, expiresAt: at(30), createdAt: at(-335) },
      { id: 'later', remaining: 10, expiresAt: at(31), createdAt: at(-334) },
      { id: 'spent', remaining: 0, expiresAt: at(5), createdAt: at(-360) },
      { id: 'gone', remaining: 10, expiresAt: at(-1), createdAt: at(-366) },
    ];
    expect(creditsToRemind(credits, now).map((c) => c.id)).toEqual(['soon', 'edge']);
  });
});

describe('demo data driver: refunds and reminders', () => {
  beforeEach(() => resetMemoryStore());

  async function readyOrder(usePoints: boolean) {
    const placed = await memoryRepo.placeOrder({
      memberId: shopper.id,
      lines: [
        { slug: 'ec-sp-003', qty: 1 },
        { slug: 'ec-bakery-001', qty: 1 },
      ],
      usePoints,
    });
    if (!placed.ok) throw new Error(placed.message);
    const paid = await memoryRepo.confirmPayment({ orderId: placed.order.id, amount: placed.order.total, staffId: staff.id });
    if (!paid.ok) throw new Error('confirm failed');
    return paid.order;
  }

  it('[31.4][AC-4] each return owes its paid share, due in 15 days, and staff mark it paid once', async () => {
    const o = await readyOrder(true);
    expect(o.total).toBe(1740);
    await memoryRepo.redeemPickup(o.pickupToken!, STORE_ID, staff.id);
    const submit = (slug: string, condition: 'frozen' | 'unopened', disposition: 'restock' | 'quarantine', key: string) =>
      memoryRepo.registerReturn({ orderId: o.id, lines: [{ slug, qty: 1, condition, disposition }], reason: '顧客退貨', requestKey: key, staffId: staff.id });
    await submit('ec-bakery-001', 'unopened', 'restock', 'key-refund-01');
    await submit('ec-sp-003', 'frozen', 'quarantine', 'key-refund-02');
    const refunds = await memoryRepo.listRefunds({ orderId: o.id });
    expect(refunds.map((r) => r.amount)).toEqual([542, 1198]);
    expect(new Date(refunds[0]!.dueAt).getTime() - new Date(refunds[0]!.createdAt).getTime()).toBe(15 * DAY);

    expect(await memoryRepo.markRefundPaid(refunds[0]!.id, staff.id)).toEqual({ ok: true, alreadyPaid: false });
    expect(await memoryRepo.markRefundPaid(refunds[0]!.id, staff.id)).toEqual({ ok: true, alreadyPaid: true });
    await expect(memoryRepo.markRefundPaid(refunds[1]!.id, shopper.id)).rejects.toThrow('forbidden');
    expect(await memoryRepo.listRefunds({ openOnly: true })).toHaveLength(1);
  });

  it('[31.6][AC-4] an overdue order refunds only what goes back on sale and settles its points', async () => {
    const o = await readyOrder(false);
    expect((await memoryRepo.getMember(shopper.id))?.points).toBe(138);
    const run = await memoryRepo.processPickupDeadlines(new Date(new Date(o.pickupDueAt!).getTime() + 60_000));
    expect(run).toEqual({ reminded: 0, overdue: 1, refunds: 1 });
    const [refund] = await memoryRepo.listRefunds({ orderId: o.id });
    expect(refund).toMatchObject({ source: 'overdue', amount: 580, refundedAt: null });
    // 18 points were earned on NT$1,860; floor(18 × 580 / 1,860) = 5 are taken back.
    expect((await memoryRepo.getMember(shopper.id))?.points).toBe(133);
    expect((await memoryRepo.getProduct('ec-bakery-001'))?.available).toBe(6);
    expect((await memoryRepo.processPickupDeadlines(new Date(new Date(o.pickupDueAt!).getTime() + 2 * DAY))).refunds).toBe(0);
  });

  it('[US-04.3][AC-4] the daily job reminds once, 30 days before a credit expires', async () => {
    const [credit] = await memoryRepo.listPointEntries(shopper.id);
    const expiresAt = new Date(credit!.expiresAt!).getTime();
    expect(await memoryRepo.remindExpiringPoints(new Date(expiresAt - 40 * DAY))).toBe(0);
    expect(await memoryRepo.remindExpiringPoints(new Date(expiresAt - 20 * DAY))).toBe(1);
    expect(await memoryRepo.remindExpiringPoints(new Date(expiresAt - 10 * DAY))).toBe(0);
    const notes = await memoryRepo.listNotifications(shopper.id);
    expect(notes.filter((n) => n.kind === 'points_expiring')).toMatchObject([{ pointEntryId: credit!.id, orderId: null }]);
  });
});
