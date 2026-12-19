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
  it('[31.5][AC-3] does not oversell the last portion', async () => {
    const first = await memoryRepo.placeOrder(order());
    const second = await memoryRepo.placeOrder(order());
    expect(first.ok).toBe(true);
    expect(second).toMatchObject({ ok: false, code: 'OUT_OF_STOCK', remaining: 0 });
  });

  it('[31.2][AC-1] sells only store stock, paid by transfer, with no shipping fee', async () => {
    expect((await memoryRepo.getProduct('fo-tiao-qiang'))?.available).toBe(4);
    const res = await memoryRepo.placeOrder(order({ lines: [{ slug: 'fo-tiao-qiang', qty: 1 }] }));
    expect(res.ok && res.order).toMatchObject({ paymentMethod: 'transfer', pickupLocationId: STORE_ID, subtotal: 1280, total: 1280 });
    expect((await memoryRepo.getProduct('fo-tiao-qiang'))?.available).toBe(3);
  });

  it('[31.2][AC-1] holds stock for 24 hours while the transfer is pending', async () => {
    const res = await memoryRepo.placeOrder(order());
    if (!res.ok) throw new Error(res.message);
    const holdMs = new Date(res.order.expiresAt!).getTime() - new Date(res.order.createdAt).getTime();
    expect(holdMs).toBe(24 * 60 * 60_000);
  });

  it('[31.3][AC-1] consumes the earliest reserved batch first when the transfer is confirmed', async () => {
    const held = await memoryRepo.placeOrder(order({ lines: [{ slug: 'fo-tiao-qiang', qty: 3 }] }));
    if (!held.ok) throw new Error(held.message);
    const paid = await confirm(held.order.id, held.order.total);
    expect(paid).toMatchObject({ ok: true, order: { status: 'ready_for_pickup', expiresAt: null } });
    expect((await memoryRepo.listLots()).find((lot) => lot.id === 'lot-3')?.qty).toBe(1);
  });

  it('[32.3][AC-2] confirms a transfer once, then reports duplicates', async () => {
    const res = await memoryRepo.placeOrder(order({ lines: [{ slug: 'fo-tiao-qiang', qty: 2 }] }));
    if (!res.ok) throw new Error(res.message);
    const a = await confirm(res.order.id, res.order.total);
    const b = await confirm(res.order.id, res.order.total);
    expect(a).toMatchObject({ ok: true, alreadyProcessed: false });
    expect(b).toMatchObject({ ok: true, alreadyProcessed: true });
    expect(a.ok && a.order.pickupToken).toMatch(/^\d{6}$/);
    expect(b.ok && b.order.pickupToken).toBe(a.ok && a.order.pickupToken);
    expect((await memoryRepo.listPointEntries(shopper.id)).filter((entry) => entry.orderId === res.order.id)).toHaveLength(1);
    expect((await memoryRepo.listNotifications(shopper.id)).filter((notice) => notice.orderId === res.order.id)).toHaveLength(1);
    expect((await memoryRepo.getProduct('fo-tiao-qiang'))?.availableByLocation[STORE_ID]).toBe(2);
  });

  it('rejects a confirmation whose amount differs from the order', async () => {
    const res = await memoryRepo.placeOrder(order());
    if (!res.ok) throw new Error(res.message);
    expect(await confirm(res.order.id, 1)).toMatchObject({ ok: false, reason: 'AMOUNT_MISMATCH' });
  });

  it('only staff can confirm a transfer', async () => {
    const res = await memoryRepo.placeOrder(order());
    if (!res.ok) throw new Error(res.message);
    await expect(memoryRepo.confirmPayment({ orderId: res.order.id, amount: res.order.total, staffId: shopper.id })).rejects.toThrow('forbidden');
  });

  it('[31.2][AC-2] releases expired holds and refunds points', async () => {
    const res = await memoryRepo.placeOrder(order({ lines: [{ slug: 'fo-tiao-qiang', qty: 1 }], usePoints: true }));
    if (!res.ok) throw new Error(res.message);
    expect((await memoryRepo.getMember(shopper.id))?.points).toBe(120 - res.order.pointsUsed);
    const later = new Date(Date.now() + 25 * 60 * 60_000);
    expect(await memoryRepo.releaseExpired(later)).toBe(1);
    expect((await memoryRepo.getOrder(res.order.id))?.status).toBe('cancelled');
    expect((await memoryRepo.getMember(shopper.id))?.points).toBe(120);
  });

  it('[32.2][AC-3] redeems a pickup once and reports a second scan', async () => {
    const res = await memoryRepo.placeOrder(order({ lines: [{ slug: 'yu-chi-geng', qty: 1 }] }));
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
});
