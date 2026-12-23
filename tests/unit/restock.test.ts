import { beforeEach, describe, expect, it } from 'vitest';
import { memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { DEMO_MEMBERS, STORE_ID } from '@/lib/data/seed';
import { NOTIFICATION_TEXT, lineMessage, notificationPath } from '@/lib/notifications/delivery';

const shopper = DEMO_MEMBERS[0]!;
const other = DEMO_MEMBERS[1]!;
const admin = DEMO_MEMBERS[2]!;
const SLUG = 'ec-hotpot-002';

async function product() {
  return (await memoryRepo.getProduct(SLUG))!;
}

/** Store lots of the product with stock, largest first. */
async function storeLots() {
  const p = await product();
  return (await memoryRepo.listLots()).filter((l) => l.productId === p.id && l.locationId === STORE_ID && l.qty > 0);
}

async function sellOut() {
  for (const lot of await storeLots()) expect(await memoryRepo.adjustStock(lot.id, -lot.qty, '測試售完', admin.id)).toEqual({ ok: true });
  expect((await product()).available).toBe(0);
}

async function restock(qty: number) {
  const id = (await product()).id;
  const lot = (await memoryRepo.listLots()).find((l) => l.productId === id && l.locationId === STORE_ID)!;
  expect(await memoryRepo.adjustStock(lot.id, qty, '補貨', admin.id)).toEqual({ ok: true });
}

const backInStock = async (memberId: string) => (await memoryRepo.listNotifications(memberId)).filter((n) => n.kind === 'back_in_stock');

beforeEach(() => resetMemoryStore());

describe('[US-12.3] back-in-stock notices', () => {
  it('[US-12.3][AC-1] a member who asked gets one notice linking to the product when it is restocked', async () => {
    const p = await product();
    await sellOut();
    expect(await memoryRepo.setRestockRequest(shopper.id, p.id, true)).toEqual({ ok: true });
    expect(await memoryRepo.hasRestockRequest(shopper.id, p.id)).toBe(true);
    expect(await backInStock(shopper.id)).toEqual([]);

    await restock(4);
    const notes = await backInStock(shopper.id);
    expect(notes).toHaveLength(1);
    expect(notes[0]!.productSlug).toBe(SLUG);
    expect(notificationPath(notes[0]!)).toBe(`/products/${SLUG}`);
    expect(NOTIFICATION_TEXT.back_in_stock).toContain('補貨');
    expect(lineMessage({ kind: 'back_in_stock', orderId: null, orderNumber: null, productSlug: SLUG }, 'https://shop.example')).toBe(
      `【喜宴好味】${NOTIFICATION_TEXT.back_in_stock}\nhttps://shop.example/products/${SLUG}`,
    );
    expect(await backInStock(other.id)).toEqual([]);
  });

  it('[US-12.3][AC-2] asking twice keeps one request and sends one notice', async () => {
    const p = await product();
    await sellOut();
    await memoryRepo.setRestockRequest(shopper.id, p.id, true);
    await memoryRepo.setRestockRequest(shopper.id, p.id, true);
    await restock(2);
    expect(await backInStock(shopper.id)).toHaveLength(1);
  });

  it('[US-12.3][AC-2] a member can stop asking, and a dish off sale cannot be requested', async () => {
    const p = await product();
    await sellOut();
    await memoryRepo.setRestockRequest(shopper.id, p.id, true);
    expect(await memoryRepo.setRestockRequest(shopper.id, p.id, false)).toEqual({ ok: true });
    expect(await memoryRepo.hasRestockRequest(shopper.id, p.id)).toBe(false);
    await restock(2);
    expect(await backInStock(shopper.id)).toEqual([]);

    const draft = (await memoryRepo.getProduct('wu-liu-ju'))!;
    expect(await memoryRepo.setRestockRequest(shopper.id, draft.id, true)).toEqual({ ok: false, message: '這項商品目前沒有販售' });
  });

  it('[US-12.3][AC-3] a quick sell-out and restock, or a re-run, never sends the notice twice', async () => {
    const p = await product();
    await sellOut();
    await memoryRepo.setRestockRequest(shopper.id, p.id, true);
    await restock(1);
    expect(await memoryRepo.hasRestockRequest(shopper.id, p.id)).toBe(false);

    await sellOut();
    await restock(3);
    expect(await memoryRepo.notifyRestocked()).toBe(0);
    expect(await memoryRepo.notifyRestocked()).toBe(0);
    expect(await backInStock(shopper.id)).toHaveLength(1);
  });

  it('[US-12.3][AC-3] stock added at the warehouse only does not count; the request waits for the pickup store', async () => {
    const p = await product();
    await sellOut();
    await memoryRepo.setRestockRequest(shopper.id, p.id, true);
    const warehouse = (await memoryRepo.listLots()).find((l) => l.productId === p.id && l.locationId === 'wh-main')!;
    expect(await memoryRepo.adjustStock(warehouse.id, 5, '倉庫進貨', admin.id)).toEqual({ ok: true });
    expect(await backInStock(shopper.id)).toEqual([]);
    expect(await memoryRepo.hasRestockRequest(shopper.id, p.id)).toBe(true);
    await restock(1);
    expect(await backInStock(shopper.id)).toHaveLength(1);
  });

  it('[US-12.3][AC-1] the notice falls back to the menu once the dish is taken off sale', async () => {
    const p = await product();
    await sellOut();
    await memoryRepo.setRestockRequest(shopper.id, p.id, true);
    await restock(1);
    await memoryRepo.setProductActive(SLUG, false);
    const [n] = await backInStock(shopper.id);
    expect(n!.productSlug).toBeNull();
    expect(notificationPath(n!)).toBe('/products');
  });
});
