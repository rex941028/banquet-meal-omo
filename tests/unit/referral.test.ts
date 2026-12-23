import { beforeEach, describe, expect, it } from 'vitest';
import { demoUpsertMember, memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { DEMO_MEMBERS, STORE_ID } from '@/lib/data/seed';
import { makeReferralCode, normalizeReferralCode, REFERRAL_ALPHABET, REFERRAL_POINTS } from '@/lib/members/referral';

const staff = DEMO_MEMBERS[1]!;
const DISH = 'ec-sp-005';

async function place(memberId: string) {
  const placed = await memoryRepo.placeOrder({ memberId, lines: [{ slug: DISH, qty: 1 }], usePoints: false });
  if (!placed.ok) throw new Error(placed.message);
  return placed.order;
}
async function buy(memberId: string) {
  const order = await place(memberId);
  const paid = await memoryRepo.confirmPayment({ orderId: order.id, amount: order.total, staffId: staff.id });
  if (!paid.ok) throw new Error(paid.reason);
  expect(await memoryRepo.redeemPickup(paid.order.pickupToken!, STORE_ID, staff.id)).toMatchObject({ status: 'ok' });
  return paid.order;
}
const referralEntries = async (memberId: string) => (await memoryRepo.listPointEntries(memberId)).filter((e) => e.kind === 'referral');
const notices = async (memberId: string) => (await memoryRepo.listNotifications(memberId)).filter((n) => n.kind === 'referral_reward');

beforeEach(() => resetMemoryStore());

describe('[21.14] referral codes', () => {
  it('[21.14][AC-1] codes are stable, readable, and the first pickup rewards both sides once with a notice', async () => {
    const code = makeReferralCode(() => 0.999);
    expect(code).toMatch(/^R[A-HJ-NP-Z2-9]{6}$/);
    expect(REFERRAL_ALPHABET).not.toMatch(/[01IO]/);
    expect(normalizeReferralCode(' r7k q2mx ')).toBe('R7KQ2MX');

    const friend = demoUpsertMember('0955200001');
    const newbie = demoUpsertMember('0955200002');
    const mine = (await memoryRepo.getReferral(friend.id)).code;
    expect((await memoryRepo.getReferral(friend.id)).code).toBe(mine);

    expect(await memoryRepo.applyReferralCode(newbie.id, mine.toLowerCase())).toEqual({ ok: true });
    expect(await memoryRepo.getReferral(newbie.id)).toMatchObject({ canEnter: false, entered: { status: 'pending' } });

    await buy(newbie.id);
    for (const id of [newbie.id, friend.id]) {
      expect(await referralEntries(id)).toEqual([expect.objectContaining({ delta: REFERRAL_POINTS })]);
      expect(await notices(id)).toHaveLength(1);
    }
    expect(await memoryRepo.getReferral(friend.id)).toMatchObject({ friendsRewarded: 1 });

    // A second pickup does not reward again.
    await buy(newbie.id);
    expect(await referralEntries(newbie.id)).toHaveLength(1);
    expect(await referralEntries(friend.id)).toHaveLength(1);
  });

  it('[21.14][AC-2] own code, unknown code, a second code, and entering after ordering are refused with a reason', async () => {
    const friend = demoUpsertMember('0955200011');
    const other = demoUpsertMember('0955200012');
    const newbie = demoUpsertMember('0955200013');
    const code = (await memoryRepo.getReferral(friend.id)).code;
    const otherCode = (await memoryRepo.getReferral(other.id)).code;

    expect(await memoryRepo.applyReferralCode(friend.id, code)).toMatchObject({ ok: false, code: 'SELF', message: '不能輸入自己的推薦碼' });
    expect(await memoryRepo.applyReferralCode(newbie.id, 'RZZZZZZ')).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    expect(await memoryRepo.applyReferralCode(newbie.id, '')).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    expect(await memoryRepo.applyReferralCode(newbie.id, code)).toEqual({ ok: true });
    expect(await memoryRepo.applyReferralCode(newbie.id, otherCode)).toMatchObject({ ok: false, code: 'ALREADY_USED' });

    const ordered = demoUpsertMember('0955200014');
    await place(ordered.id);
    expect(await memoryRepo.getReferral(ordered.id)).toMatchObject({ canEnter: false, entered: null });
    expect(await memoryRepo.applyReferralCode(ordered.id, code)).toMatchObject({ ok: false, code: 'ALREADY_ORDERED', message: expect.stringContaining('第一次下單前') });
  });

  it('[21.14][AC-3] a cancelled first order gives nothing; a returned rewarding order takes both rewards back and never rewards again', async () => {
    const friend = demoUpsertMember('0955200021');
    const newbie = demoUpsertMember('0955200022');
    const code = (await memoryRepo.getReferral(friend.id)).code;
    expect(await memoryRepo.applyReferralCode(newbie.id, code)).toEqual({ ok: true });

    const cancelled = await place(newbie.id);
    expect(await memoryRepo.cancelOrder(cancelled.id, newbie.id)).toMatchObject({ ok: true });
    expect(await referralEntries(newbie.id)).toHaveLength(0);
    expect(await referralEntries(friend.id)).toHaveLength(0);
    expect(await memoryRepo.getReferral(newbie.id)).toMatchObject({ entered: { status: 'pending' } });

    const picked = await buy(newbie.id);
    expect(await referralEntries(friend.id)).toHaveLength(1);
    const res = await memoryRepo.registerReturn({
      orderId: picked.id,
      lines: [{ slug: DISH, qty: 1, condition: 'frozen', disposition: 'quarantine' }],
      reason: '顧客退貨',
      requestKey: 'referral-return-1',
      staffId: staff.id,
    });
    expect(res).toMatchObject({ ok: true });
    for (const id of [newbie.id, friend.id]) {
      const claws = (await memoryRepo.listPointEntries(id)).filter((e) => e.kind === 'clawback' && e.reason.includes('推薦'));
      expect(claws).toEqual([expect.objectContaining({ delta: -REFERRAL_POINTS })]);
    }
    expect(await memoryRepo.getReferral(newbie.id)).toMatchObject({ entered: { status: 'void' } });

    await buy(newbie.id);
    expect(await referralEntries(newbie.id)).toHaveLength(1);
    expect(await referralEntries(friend.id)).toHaveLength(1);
  });
});
