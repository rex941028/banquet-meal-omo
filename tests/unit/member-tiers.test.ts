import { beforeEach, describe, expect, it } from 'vitest';
import { demoUpsertMember, memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { DEMO_MEMBERS, STORE_ID } from '@/lib/data/seed';
import { nextTier, tierFor, tierPointsFor, tierSpend } from '@/lib/members/tiers';

const staff = DEMO_MEMBERS[1]!;
const DISH = 'ec-sp-005'; // NT$780, frozen, 30 at the store

async function buy(memberId: string, qty: number, pickUp = true) {
  const placed = await memoryRepo.placeOrder({ memberId, lines: [{ slug: DISH, qty }], usePoints: false });
  if (!placed.ok) throw new Error(placed.message);
  const paid = await memoryRepo.confirmPayment({ orderId: placed.order.id, amount: placed.order.total, staffId: staff.id });
  if (!paid.ok) throw new Error(paid.reason);
  if (pickUp) expect(await memoryRepo.redeemPickup(paid.order.pickupToken!, STORE_ID, staff.id)).toMatchObject({ status: 'ok' });
  return (await memoryRepo.getOrder(paid.order.id))!;
}

const earnOf = async (memberId: string, orderId: string) =>
  (await memoryRepo.listPointEntries(memberId)).filter((e) => e.orderId === orderId && e.kind === 'earn');

beforeEach(() => resetMemoryStore());

describe('[21.1] member tiers', () => {
  it('[21.1][AC-1] thresholds, multipliers and integer points follow the tier table', () => {
    expect(tierFor(0).tier).toBe('regular');
    expect(tierFor(2999).tier).toBe('regular');
    expect(tierFor(3000).tier).toBe('silver');
    expect(tierFor(8000).tier).toBe('gold');
    expect(tierPointsFor(3120, 100)).toBe(31);
    expect(tierPointsFor(3120, 150)).toBe(46);
    expect(tierPointsFor(199, 200)).toBe(3);
    expect(nextTier(2500)).toMatchObject({ rule: { tier: 'silver' }, need: 500 });
    expect(nextTier(9000)).toBeNull();
  });

  it('[21.1][AC-1] reaching the threshold on pickup raises the tier, and the next order earns at the new rate with the rate in the ledger', async () => {
    const m = demoUpsertMember('0955100001');
    expect(await memoryRepo.getMemberTier(m.id)).toMatchObject({ tier: 'regular', spend: 0, next: { tier: 'silver', need: 3000 } });

    const first = await buy(m.id, 4);
    expect(first.total).toBeGreaterThanOrEqual(3000);
    // Paid while still regular: base rate, no multiplier note.
    expect((await earnOf(m.id, first.id))[0]).toMatchObject({ delta: tierPointsFor(first.total, 100), multiplierPct: 100 });

    const status = await memoryRepo.getMemberTier(m.id);
    expect(status).toMatchObject({ tier: 'silver', label: '銀卡會員', multiplierPct: 150, spend: first.total });
    expect(status.changes).toHaveLength(1);
    expect(status.changes[0]).toMatchObject({ fromTier: 'regular', toTier: 'silver', spend: first.total });

    const second = await buy(m.id, 1, false);
    const earn = (await earnOf(m.id, second.id))[0]!;
    expect(earn).toMatchObject({ delta: tierPointsFor(second.total, 150), multiplierPct: 150 });
    expect(earn.reason).toContain('銀卡會員 1.5 倍');
  });

  it('[21.1][AC-2] a return takes its refund out of the spend, lowers the tier, and claws back only what the order earned', async () => {
    const m = demoUpsertMember('0955100002');
    const silver = await buy(m.id, 4);
    const paidAtSilver = await buy(m.id, 1);
    expect((await memoryRepo.getMemberTier(m.id)).tier).toBe('silver');
    const earned = (await earnOf(m.id, paidAtSilver.id))[0]!.delta;
    expect(earned).toBe(tierPointsFor(paidAtSilver.total, 150));

    const res = await memoryRepo.registerReturn({
      orderId: silver.id,
      lines: [{ slug: DISH, qty: 3, condition: 'frozen', disposition: 'quarantine' }],
      reason: '顧客退貨',
      requestKey: 'tier-return-1',
      staffId: staff.id,
    });
    expect(res).toMatchObject({ ok: true });
    const refunded = (await memoryRepo.listRefunds({ orderId: silver.id })).reduce((sum, r) => sum + r.amount, 0);
    const status = await memoryRepo.getMemberTier(m.id);
    expect(status.spend).toBe(silver.total - refunded + paidAtSilver.total);
    expect(status.tier).toBe('regular');
    expect(status.changes.map((c) => `${c.fromTier}>${c.toTier}`)).toEqual(['silver>regular', 'regular>silver']);

    // The return claws back from the order it belongs to, at what that order earned.
    const claw = (await memoryRepo.listPointEntries(m.id)).filter((e) => e.kind === 'clawback' && e.orderId === silver.id);
    expect(-claw.reduce((sum, e) => sum + e.delta, 0)).toBe(Math.floor((tierPointsFor(silver.total, 100) * 3) / 4));
  });

  it('[21.1][AC-3] re-running the daily job changes nothing, and orders older than 12 months drop out once', async () => {
    const m = demoUpsertMember('0955100003');
    const order = await buy(m.id, 4);
    expect(await memoryRepo.refreshMemberTiers()).toBe(0);
    expect(await memoryRepo.refreshMemberTiers()).toBe(0);
    expect((await memoryRepo.getMemberTier(m.id)).changes).toHaveLength(1);
    const pointsBefore = (await memoryRepo.listPointEntries(m.id)).length;

    const later = new Date(new Date(order.pickedUpAt!).getTime() + 366 * 24 * 60 * 60_000);
    expect(await memoryRepo.refreshMemberTiers(later)).toBe(1);
    expect(await memoryRepo.refreshMemberTiers(later)).toBe(0);
    const status = await memoryRepo.getMemberTier(m.id);
    expect(status).toMatchObject({ tier: 'regular', spend: 0 });
    expect(status.changes).toHaveLength(2);
    expect(status.changes[0]).toMatchObject({ toTier: 'regular', reason: '每日重算（近 12 個月）' });
    // Tier changes never add or remove points by themselves.
    expect((await memoryRepo.listPointEntries(m.id)).length).toBe(pointsBefore);
    expect(tierSpend([{ total: 5000, status: 'cancelled', pickedUpAt: null, returnRefunds: 0 }], new Date())).toBe(0);
  });
});
