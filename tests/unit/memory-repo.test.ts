import { beforeEach, describe, expect, it } from 'vitest';
import { memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { DEMO_MEMBERS, STORE_ID } from '@/lib/data/seed';
import type { CreateOrderInput } from '@/types/contracts';

const shopper = DEMO_MEMBERS[0]!;
const staff = DEMO_MEMBERS[1]!;
const order = (over: Partial<CreateOrderInput> = {}): CreateOrderInput => ({
  memberId: shopper.id,
  lines: [{ slug: 'dong-po-rou', qty: 1 }],
  usePoints: false,
  ...over,
});
const confirm = (orderId: string, amount: number) => memoryRepo.confirmPayment({ orderId, amount, staffId: staff.id });

beforeEach(() => resetMemoryStore());

describe('demo data driver mirrors the database functions', () => {
  it('[31.5][AC-3][31.2][AC-3] does not oversell the last portion', async () => {
    const first = await memoryRepo.placeOrder(order());
    const second = await memoryRepo.placeOrder(order());
    expect(first.ok).toBe(true);
    expect(second).toMatchObject({ ok: false, code: 'OUT_OF_STOCK', remaining: 0 });
  });

  it('[31.2][AC-3] places one order when the same checkout is sent twice', async () => {
    const before = (await memoryRepo.getMember(shopper.id))!.points;
    const input = order({ lines: [{ slug: 'ec-sp-004', qty: 1 }], usePoints: true, requestKey: 'checkout-171-a' });
    const [first, again] = await Promise.all([memoryRepo.placeOrder(input), memoryRepo.placeOrder(input)]);
    if (!first.ok || !again.ok) throw new Error('both should answer with the order');
    // A late resend arrives after the cart was emptied.
    const late = await memoryRepo.placeOrder({ ...input, lines: [] });
    expect(first.order.pointsUsed).toBeGreaterThan(0);
    expect([again.order.id, late.ok && late.order.id]).toEqual([first.order.id, first.order.id]);
    expect(await memoryRepo.listMemberOrders(shopper.id)).toHaveLength(1);
    expect((await memoryRepo.getProduct('ec-sp-004'))?.available).toBe(19);
    expect((await memoryRepo.getMember(shopper.id))!.points).toBe(before - first.order.pointsUsed);
  });

  it('[31.2][AC-3] lets a checkout that failed be corrected and sent again', async () => {
    const short = await memoryRepo.placeOrder(order({ lines: [{ slug: 'ec-sp-004', qty: 21 }], requestKey: 'checkout-171-b' }));
    expect(short).toMatchObject({ ok: false, code: 'OUT_OF_STOCK' });
    const fixed = await memoryRepo.placeOrder(order({ lines: [{ slug: 'ec-sp-004', qty: 2 }], requestKey: 'checkout-171-b' }));
    expect(fixed.ok && fixed.order.items).toMatchObject([{ qty: 2 }]);
  });

  it('[31.2][AC-3] treats a new checkout, or another member, as a new order', async () => {
    const lines = [{ slug: 'ec-sp-004', qty: 1 }];
    const first = await memoryRepo.placeOrder(order({ lines, requestKey: 'checkout-171-a' }));
    const next = await memoryRepo.placeOrder(order({ lines, requestKey: 'checkout-171-c' }));
    const other = await memoryRepo.placeOrder(order({ lines, requestKey: 'checkout-171-a', memberId: staff.id }));
    if (!first.ok || !next.ok || !other.ok) throw new Error('all three should be placed');
    expect(new Set([first.order.id, next.order.id, other.order.id]).size).toBe(3);
    expect(other.order.memberId).toBe(staff.id);
  });

  it('[31.2][AC-1] sells only store stock, paid by transfer, with no shipping fee', async () => {
    expect((await memoryRepo.getProduct('ec-sp-004'))?.available).toBe(20);
    const res = await memoryRepo.placeOrder(order({ lines: [{ slug: 'ec-sp-004', qty: 1 }] }));
    expect(res.ok && res.order).toMatchObject({ paymentMethod: 'transfer', pickupLocationId: STORE_ID, subtotal: 2680, total: 2680 });
    expect((await memoryRepo.getProduct('ec-sp-004'))?.available).toBe(19);
  });

  it('[31.2][AC-1] holds stock for 24 hours while the transfer is pending', async () => {
    const res = await memoryRepo.placeOrder(order());
    if (!res.ok) throw new Error(res.message);
    const holdMs = new Date(res.order.expiresAt!).getTime() - new Date(res.order.createdAt).getTime();
    expect(holdMs).toBe(24 * 60 * 60_000);
  });

  it('[31.3][AC-1] keeps stock reserved at confirmation and deducts the earliest batch at pickup', async () => {
    const held = await memoryRepo.placeOrder(order({ lines: [{ slug: 'ec-sp-004', qty: 3 }] }));
    if (!held.ok) throw new Error(held.message);
    const paid = await confirm(held.order.id, held.order.total);
    expect(paid).toMatchObject({ ok: true, order: { status: 'ready_for_pickup', expiresAt: null } });
    expect((await memoryRepo.listLots()).find((lot) => lot.id === 'lot-ec-sp-004-s')?.qty).toBe(20);
    expect((await memoryRepo.getProduct('ec-sp-004'))?.available).toBe(17);
    if (!paid.ok) throw new Error('confirm failed');
    expect((await memoryRepo.redeemPickup(paid.order.pickupToken!, STORE_ID, staff.id)).status).toBe('ok');
    expect((await memoryRepo.listLots()).find((lot) => lot.id === 'lot-ec-sp-004-s')?.qty).toBe(17);
    expect((await memoryRepo.getProduct('ec-sp-004'))?.available).toBe(17);
  });

  it('[32.3][AC-2] confirms a transfer once, then reports duplicates', async () => {
    const res = await memoryRepo.placeOrder(order({ lines: [{ slug: 'ec-sp-004', qty: 2 }] }));
    if (!res.ok) throw new Error(res.message);
    const a = await confirm(res.order.id, res.order.total);
    const b = await confirm(res.order.id, res.order.total);
    expect(a).toMatchObject({ ok: true, alreadyProcessed: false });
    expect(b).toMatchObject({ ok: true, alreadyProcessed: true });
    expect(a.ok && a.order.pickupToken).toMatch(/^\d{6}$/);
    expect(b.ok && b.order.pickupToken).toBe(a.ok && a.order.pickupToken);
    expect((await memoryRepo.listPointEntries(shopper.id)).filter((entry) => entry.orderId === res.order.id)).toHaveLength(1);
    expect((await memoryRepo.listNotifications(shopper.id)).filter((notice) => notice.orderId === res.order.id)).toHaveLength(1);
    expect((await memoryRepo.getProduct('ec-sp-004'))?.availableByLocation[STORE_ID]).toBe(18);
  });

  it('[32.3][AC-3] rejects a confirmation whose amount differs from the order', async () => {
    const res = await memoryRepo.placeOrder(order());
    if (!res.ok) throw new Error(res.message);
    expect(await confirm(res.order.id, 1)).toMatchObject({ ok: false, reason: 'AMOUNT_MISMATCH' });
  });

  it('[1.2][AC-3] only staff can confirm a transfer', async () => {
    const res = await memoryRepo.placeOrder(order());
    if (!res.ok) throw new Error(res.message);
    await expect(memoryRepo.confirmPayment({ orderId: res.order.id, amount: res.order.total, staffId: shopper.id })).rejects.toThrow('forbidden');
  });

  it('[31.2][AC-2] releases expired holds and refunds points', async () => {
    const res = await memoryRepo.placeOrder(order({ lines: [{ slug: 'ec-sp-004', qty: 1 }], usePoints: true }));
    if (!res.ok) throw new Error(res.message);
    expect((await memoryRepo.getMember(shopper.id))?.points).toBe(120 - res.order.pointsUsed);
    const later = new Date(Date.now() + 25 * 60 * 60_000);
    expect(await memoryRepo.releaseExpired(later)).toBe(1);
    expect((await memoryRepo.getOrder(res.order.id))?.status).toBe('cancelled');
    expect((await memoryRepo.getMember(shopper.id))?.points).toBe(120);
  });

  it('[32.2][AC-3] redeems a pickup once and reports a second scan', async () => {
    const res = await memoryRepo.placeOrder(order({ lines: [{ slug: 'ec-sp-003', qty: 1 }] }));
    if (!res.ok) throw new Error(res.message);
    expect((await memoryRepo.redeemPickup('000000', STORE_ID, staff.id)).status).toBe('not_found');
    const paid = await confirm(res.order.id, res.order.total);
    if (!paid.ok) throw new Error('confirm failed');
    const token = paid.order.pickupToken!;
    expect((await memoryRepo.redeemPickup(token, STORE_ID, staff.id)).status).toBe('ok');
    expect((await memoryRepo.redeemPickup(token, STORE_ID, staff.id)).status).toBe('already');
  });

  it('[31.3][AC-2] an unconfirmed order cannot be picked up yet', async () => {
    const res = await memoryRepo.placeOrder(order());
    if (!res.ok) throw new Error(res.message);
    const queue = await memoryRepo.listPickupQueue(STORE_ID);
    expect(queue.some((q) => q.order.id === res.order.id)).toBe(false);
  });

  it('[US-04.3][AC-1] the ledger records each credit with its expiry and expires it once', async () => {
    const [seed] = await memoryRepo.listPointEntries(shopper.id);
    expect(seed).toMatchObject({ kind: 'earn', delta: 120, remaining: 120 });
    const inThirteenMonths = new Date(Date.now() + 400 * 24 * 60 * 60_000);
    expect(await memoryRepo.expirePoints(inThirteenMonths)).toBe(120);
    expect(await memoryRepo.expirePoints(inThirteenMonths)).toBe(0);
    expect((await memoryRepo.getMember(shopper.id))?.points).toBe(0);
    expect((await memoryRepo.listPointEntries(shopper.id))[0]).toMatchObject({ kind: 'expire', delta: -120 });
  });

  it('[US-04.3][AC-2] a member with no points sees an empty ledger, not an error', async () => {
    expect(await memoryRepo.listPointEntries(staff.id)).toEqual([]);
  });

  it('[US-04.4][AC-3] the member cancels a pending order once: stock and points come back', async () => {
    const res = await memoryRepo.placeOrder(order({ usePoints: true }));
    if (!res.ok) throw new Error(res.message);
    expect(res.order.pointsUsed).toBe(104);
    expect(await memoryRepo.cancelOrder(res.order.id, staff.id)).toEqual({ ok: false, reason: 'NOT_FOUND' });
    expect(await memoryRepo.cancelOrder(res.order.id, shopper.id)).toEqual({ ok: true, alreadyCancelled: false });
    expect(await memoryRepo.cancelOrder(res.order.id, shopper.id)).toEqual({ ok: true, alreadyCancelled: true });
    expect((await memoryRepo.getMember(shopper.id))?.points).toBe(120);
    expect((await memoryRepo.getProduct('dong-po-rou'))?.available).toBe(1);
    const refunds = (await memoryRepo.listPointEntries(shopper.id)).filter((e) => e.kind === 'refund');
    expect(refunds).toHaveLength(1);
  });

  it('[US-04.4][AC-3] a confirmed order can no longer be cancelled by the member', async () => {
    const res = await memoryRepo.placeOrder(order());
    if (!res.ok) throw new Error(res.message);
    await confirm(res.order.id, res.order.total);
    expect(await memoryRepo.cancelOrder(res.order.id, shopper.id)).toEqual({ ok: false, reason: 'NOT_PENDING' });
  });
});
