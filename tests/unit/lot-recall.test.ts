import { beforeEach, describe, expect, it } from 'vitest';
import { demoUpsertMember, memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { DEMO_MEMBERS, STORE_ID } from '@/lib/data/seed';
import { NOTIFICATION_TEXT, notificationPath } from '@/lib/notifications/delivery';

const shopper = DEMO_MEMBERS[0]!;
const staff = DEMO_MEMBERS[1]!;
const admin = DEMO_MEMBERS[2]!;
const SLUG = 'hong-xun-mi-gao';
const LOT = 'HXM-S01'; // the only store lot of this product in the seed (3 units)

async function buy(memberId: string, qty = 1, pickUp = true) {
  const placed = await memoryRepo.placeOrder({ memberId, lines: [{ slug: SLUG, qty }], usePoints: false });
  if (!placed.ok) throw new Error(placed.message);
  const paid = await memoryRepo.confirmPayment({ orderId: placed.order.id, amount: placed.order.total, staffId: staff.id });
  if (!paid.ok) throw new Error(paid.reason);
  if (pickUp) expect(await memoryRepo.redeemPickup(paid.order.pickupToken!, STORE_ID, staff.id)).toMatchObject({ status: 'ok' });
  return paid.order;
}

/** Test setup only: a second store lot of the same product, so open orders can move to it. */
function addStoreLot(qty: number) {
  const store = (globalThis as unknown as { __bmoStore: { lots: { id: string; productId: string; locationId: string; lotNo: string; qty: number; expiresOn: string }[] } }).__bmoStore;
  const base = store.lots.find((l) => l.lotNo === LOT)!;
  store.lots.push({ ...base, id: 'lot-test-2', lotNo: 'HXM-S02', qty });
}

const recallNotes = async (memberId: string) => (await memoryRepo.listNotifications(memberId)).filter((n) => n.kind === 'lot_recall');
const available = async () => (await memoryRepo.getProduct(SLUG))!.available;

beforeEach(() => resetMemoryStore());

describe('[US-13.2] lot recalls', () => {
  it('[US-13.2][AC-1] lists picked-up orders with masked phones, stops the lot and notifies each member once', async () => {
    const other = demoUpsertMember('0955123456');
    const late = demoUpsertMember('0966000777');
    const a = await buy(shopper.id);
    const b = await buy(other.id);
    addStoreLot(5);
    const open = await buy(late.id, 1, false); // paid, not picked up yet: still holds HXM-S01

    const preview = (await memoryRepo.previewLotRecall(' hxm-s01 '))!;
    expect(preview).toMatchObject({ lotNo: LOT, productName: '紅蟳米糕', recall: null });
    expect(preview.orders.map((o) => o.orderId).sort()).toEqual([a.id, b.id].sort());
    expect(preview.orders.find((o) => o.orderId === b.id)).toMatchObject({ maskedPhone: '0955-***-456', qty: 1 });
    expect(preview.orders.some((o) => o.orderId === open.id)).toBe(false);

    expect(await available()).toBe(5); // HXM-S01: 1 left, held by the open order; HXM-S02: 5
    const res = await memoryRepo.recallLot(LOT, '供應商通知原料可能受污染', admin.id);
    expect(res).toMatchObject({ ok: true, already: false, recall: { lotNo: LOT, ordersCount: 2, membersNotified: 2, reservationsMoved: 1, ordersShort: 0 } });

    // The recalled lot is no longer sold; the open order now takes the other lot.
    expect(await available()).toBe(4);
    expect((await memoryRepo.listLots()).find((l) => l.lotNo === LOT)!.qty).toBe(1); // stock is kept for the store to pull, never sold
    expect(await recallNotes(shopper.id)).toHaveLength(1);
    expect(await recallNotes(other.id)).toHaveLength(1);
    expect(await recallNotes(late.id)).toEqual([]);
    const note = (await recallNotes(other.id))[0]!;
    expect(note.orderId).toBe(b.id);
    expect(notificationPath(note)).toBe(`/account/orders/${b.id}`);
    expect(NOTIFICATION_TEXT.lot_recall).toContain('召回');
    expect(await memoryRepo.listLotRecalls()).toHaveLength(1);
  });

  it('[US-13.2][AC-1] [30.3][AC-1] [AC-2] stock alerts leave out a recalled lot, and list it again only once it is past its date', async () => {
    const order = await buy(shopper.id);
    const productId = order.items[0]!.productId;
    const alerts = async (now?: Date) => (await memoryRepo.listStockAlerts(now)).filter((a) => a.productId === productId).map((a) => [a.kind, a.level, a.lotNo, a.qty]);
    const store = (globalThis as unknown as { __bmoStore: { lots: { lotNo: string; expiresOn: string }[] } }).__bmoStore;
    const lot = store.lots.find((l) => l.lotNo === LOT)!;
    lot.expiresOn = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    expect(await alerts()).toEqual([['low_stock', 'low', null, 2], ['expiring', 'd7', LOT, 2]]);

    expect(await memoryRepo.recallLot(LOT, '供應商通知原料可能受污染', admin.id)).toMatchObject({ ok: true });
    expect(await available()).toBe(0);
    expect(await alerts()).toEqual([['low_stock', 'out', null, 0]]);
    expect(await alerts(new Date(Date.now() + 10 * 86_400_000))).toEqual([['low_stock', 'out', null, 0], ['expired', 'expired', LOT, 2]]);
  });

  it('[US-13.2][AC-2] an unknown lot, or a lot nobody picked up, finds nothing and creates no recall', async () => {
    expect(await memoryRepo.previewLotRecall('NO-SUCH-LOT')).toBeNull();
    expect(await memoryRepo.recallLot('NO-SUCH-LOT', '測試原因', admin.id)).toMatchObject({ ok: false, code: 'NOT_FOUND' });

    const warehouse = (await memoryRepo.previewLotRecall('HXM-A01'))!;
    expect(warehouse.orders).toEqual([]);
    expect(await memoryRepo.recallLot('HXM-A01', '測試原因', admin.id)).toMatchObject({ ok: false, code: 'NO_ORDERS' });

    expect(await memoryRepo.listLotRecalls()).toEqual([]);
    expect(await recallNotes(shopper.id)).toEqual([]);
    expect(await available()).toBe(3);
  });

  it('[US-13.2][AC-3] a lot is recalled once, a member with two orders gets one notice, and only admins may recall', async () => {
    const first = await buy(shopper.id);
    const second = await buy(shopper.id);

    expect(await memoryRepo.recallLot(LOT, '測試原因', staff.id)).toMatchObject({ ok: false, code: 'FORBIDDEN' });
    expect(await memoryRepo.recallLot(LOT, ' ', admin.id)).toMatchObject({ ok: false, code: 'INVALID' });
    expect(await memoryRepo.listLotRecalls()).toEqual([]);

    const done = await memoryRepo.recallLot(LOT, '測試原因', admin.id);
    expect(done).toMatchObject({ ok: true, already: false, recall: { ordersCount: 2, membersNotified: 1 } });
    const notes = await recallNotes(shopper.id);
    expect(notes).toHaveLength(1);
    expect([first.id, second.id]).toContain(notes[0]!.orderId);

    const again = await memoryRepo.recallLot('hxm-s01', '再按一次', admin.id);
    expect(again).toMatchObject({ ok: true, already: true });
    expect(again.ok && done.ok && again.recall.id === done.recall.id).toBe(true);
    expect(await recallNotes(shopper.id)).toHaveLength(1);
    expect(await memoryRepo.listLotRecalls()).toHaveLength(1);
    expect((await memoryRepo.previewLotRecall(LOT))!.recall).toMatchObject({ reason: '測試原因' });
  });
});
