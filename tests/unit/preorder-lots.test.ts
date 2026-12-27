import { beforeEach, describe, expect, it } from 'vitest';
import { memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { DEMO_MEMBERS, STORE_ID } from '@/lib/data/seed';
import { holdsStock, pickupDates, taipeiToday } from '@/lib/preorders/rules';
import type { Order } from '@/types/domain';

const shopper = DEMO_MEMBERS[0]!;
const staff = DEMO_MEMBERS[1]!;
const admin = DEMO_MEMBERS[2]!;
const OPEN = '55555555-0000-4000-8000-000000000001';
const SLUG = 'ec-hotpot-001'; // one store lot in the seed: EC-HOTPOT-001-S01, 5 units
const LOT = 'lot-ec-hotpot-001-s';
const DAY = 86_400_000;

/** Test setup only: the demo store behind the repo, to move a pickup date or read what was written off. */
const store = () =>
  (globalThis as unknown as { __bmoStore: { orders: Order[]; lots: { id: string; qty: number }[]; disposals: { orderId: string | null; lotId: string | null; qty: number }[] } }).__bmoStore;
const lotQty = () => store().lots.find((l) => l.id === LOT)!.qty;
const available = async () => (await memoryRepo.getProduct(SLUG))!.available;

async function preorder(qty: number, daysAhead?: number): Promise<Order> {
  const day = pickupDates((await memoryRepo.getPreorderCampaign(OPEN))!, new Date())[0]!;
  const placed = await memoryRepo.placePreorder({ memberId: shopper.id, campaignId: OPEN, lines: [{ slug: SLUG, qty }], pickupOn: day });
  if (!placed.ok) throw new Error(placed.message);
  const paid = await memoryRepo.confirmPayment({ orderId: placed.order.id, amount: placed.order.total, staffId: staff.id });
  if (!paid.ok) throw new Error(paid.reason);
  if (daysAhead !== undefined) store().orders.find((o) => o.id === placed.order.id)!.preorder!.pickupOn = taipeiToday(new Date(Date.now() + daysAhead * DAY));
  return paid.order;
}

beforeEach(() => resetMemoryStore());

describe('preorder pickup takes and records lots (US-12.1, US-13.2)', () => {
  it('[31.3][AC-1] picking up a preorder deducts the lot, so a recall finds its buyer', async () => {
    const order = await preorder(2);
    expect(await memoryRepo.redeemPickup(order.pickupToken!, STORE_ID, staff.id)).toMatchObject({ status: 'ok' });
    expect(lotQty()).toBe(3);
    expect((await memoryRepo.previewLotRecall('EC-HOTPOT-001-S01'))!.orders).toMatchObject([{ orderId: order.id, qty: 2 }]);
    expect((await memoryRepo.redeemPickup(order.pickupToken!, STORE_ID, staff.id)).status).toBe('already');
    expect(lotQty()).toBe(3);
  });

  it('[補充][US-12.1][AC-2] goods that are not on record are not handed over until they are registered', async () => {
    const order = await preorder(8);
    const refused = { status: 'no_stock', order: { id: order.id }, missing: '圍爐守歲・御膳漢方薑母鴨 3 份' };
    expect(await memoryRepo.lookupPickup(order.pickupToken!, STORE_ID)).toMatchObject(refused);
    expect(await memoryRepo.redeemPickup(order.pickupToken!, STORE_ID, staff.id)).toMatchObject(refused);
    expect([lotQty(), (await memoryRepo.getOrder(order.id))!.status]).toEqual([5, 'ready_for_pickup']);
    expect(await memoryRepo.adjustStock(LOT, 3, '新批次入庫', admin.id)).toMatchObject({ ok: true });
    expect((await memoryRepo.redeemPickup(order.pickupToken!, STORE_ID, staff.id)).status).toBe('ok');
    expect(lotQty()).toBe(0);
  });

  it('[補充][US-12.1][AC-1] stock is kept for paid preorders from 3 days before the pickup date', async () => {
    const now = new Date('2027-01-22T01:00:00Z'); // 01/22 09:00 in Taipei
    expect([holdsStock('2027-01-26', now), holdsStock('2027-01-25', now), holdsStock('2027-01-20', now)]).toEqual([false, true, true]);
    await preorder(1, 4);
    expect(await available()).toBe(5);
    const order = await preorder(3, 3);
    expect(await available()).toBe(2);
    expect(await memoryRepo.placeOrder({ memberId: shopper.id, lines: [{ slug: SLUG, qty: 3 }], usePoints: false })).toMatchObject({ ok: false, code: 'OUT_OF_STOCK', remaining: 2 });
    expect((await memoryRepo.placeOrder({ memberId: shopper.id, lines: [{ slug: SLUG, qty: 2 }], usePoints: false })).ok).toBe(true);
    expect((await memoryRepo.redeemPickup(order.pickupToken!, STORE_ID, staff.id)).status).toBe('ok');
  });

  it('[31.6][AC-2] an unclaimed frozen preorder is written off with its lot', async () => {
    const order = await preorder(2);
    const run = await memoryRepo.processPickupDeadlines(new Date(new Date(order.pickupDueAt!).getTime() + 3_600_000));
    expect(run.overdue).toBe(1);
    expect(store().disposals.filter((d) => d.orderId === order.id)).toMatchObject([{ lotId: LOT, qty: 2 }]);
    expect(lotQty()).toBe(3);
  });
});
