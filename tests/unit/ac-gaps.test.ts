import { beforeEach, describe, expect, it } from 'vitest';
import { memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { DEMO_MEMBERS, STORE_ID, WAREHOUSE_ID } from '@/lib/data/seed';
import type { CreateOrderInput } from '@/types/contracts';

// Acceptance criteria that had no test yet; see docs/test-traceability.md.
const shopper = DEMO_MEMBERS[0]!;
const staff = DEMO_MEMBERS[1]!;
const order = (over: Partial<CreateOrderInput> = {}): CreateOrderInput => ({
  memberId: shopper.id,
  lines: [{ slug: 'ec-sp-004', qty: 1 }],
  usePoints: false,
  ...over,
});
const available = async (slug: string) => (await memoryRepo.getProduct(slug))?.available;

beforeEach(() => resetMemoryStore());

describe('stock is re-checked on the server', () => {
  it('[31.5][AC-2] an order for more than the stock is refused and creates nothing', async () => {
    const before = await available('ec-sp-004');
    const ordersBefore = (await memoryRepo.listMemberOrders(shopper.id)).length;
    const res = await memoryRepo.placeOrder(order({ lines: [{ slug: 'ec-sp-004', qty: before! + 1 }] }));
    expect(res).toMatchObject({ ok: false, code: 'OUT_OF_STOCK', remaining: before });
    expect(await available('ec-sp-004')).toBe(before);
    expect(await memoryRepo.listMemberOrders(shopper.id)).toHaveLength(ordersBefore);
  });

  it('[31.1][AC-3] a stale page cannot promise stock another order already took', async () => {
    const first = await memoryRepo.placeOrder(order({ lines: [{ slug: 'dong-po-rou', qty: 1 }] }));
    expect(first.ok).toBe(true);
    expect(await available('dong-po-rou')).toBe(0);
    const second = await memoryRepo.placeOrder(order({ lines: [{ slug: 'dong-po-rou', qty: 1 }, { slug: 'ec-sp-004', qty: 1 }] }));
    expect(second).toMatchObject({ ok: false, code: 'OUT_OF_STOCK', slug: 'dong-po-rou' });
    expect(await available('ec-sp-004')).toBe(20);
  });
});

describe('product changes keep existing orders intact', () => {
  it('[31.8][AC-3] a price change or delisting keeps the snapshot on orders already placed', async () => {
    const placed = await memoryRepo.placeOrder(order());
    if (!placed.ok) throw new Error(placed.message);
    const product = (await memoryRepo.getProduct('ec-sp-004'))!;
    await memoryRepo.updateProduct('ec-sp-004', { ...product, price: product.price + 500 });
    await memoryRepo.setProductActive('ec-sp-004', false);
    expect((await memoryRepo.getProduct('ec-sp-004'))?.price).toBe(product.price + 500);
    expect((await memoryRepo.listProducts()).some((p) => p.slug === 'ec-sp-004')).toBe(false);
    const kept = await memoryRepo.getOrder(placed.order.id);
    expect(kept?.items[0]).toMatchObject({ name: product.name, unitPrice: product.price, qty: 1 });
    expect(kept?.total).toBe(placed.order.total);
  });
});

describe('pickup vouchers', () => {
  it('[32.3][AC-1] confirming the transfer issues one pickup code bound to the order and store, and notifies the member', async () => {
    const placed = await memoryRepo.placeOrder(order());
    if (!placed.ok) throw new Error(placed.message);
    expect(placed.order.pickupToken ?? null).toBeNull();
    const paid = await memoryRepo.confirmPayment({ orderId: placed.order.id, amount: placed.order.total, staffId: staff.id });
    if (!paid.ok) throw new Error('confirm failed');
    expect(paid.order.pickupToken).toMatch(/^\d{6}$/);
    expect(paid.order.pickupLocationId).toBe(STORE_ID);
    expect((await memoryRepo.listNotifications(shopper.id)).filter((n) => n.orderId === placed.order.id)).toHaveLength(1);
  });

  it('[32.3][AC-3] an unconfirmed or cancelled order never gets a usable pickup code', async () => {
    const placed = await memoryRepo.placeOrder(order());
    if (!placed.ok) throw new Error(placed.message);
    expect((await memoryRepo.getOrder(placed.order.id))?.pickupToken ?? null).toBeNull();
    expect(await memoryRepo.cancelOrder(placed.order.id, shopper.id)).toMatchObject({ ok: true });
    const late = await memoryRepo.confirmPayment({ orderId: placed.order.id, amount: placed.order.total, staffId: staff.id });
    expect(late.ok).toBe(false);
    expect((await memoryRepo.getOrder(placed.order.id))?.pickupToken ?? null).toBeNull();
  });

  it('[32.2][AC-1] a valid code at the right store opens the pickup for that order', async () => {
    const placed = await memoryRepo.placeOrder(order());
    if (!placed.ok) throw new Error(placed.message);
    const paid = await memoryRepo.confirmPayment({ orderId: placed.order.id, amount: placed.order.total, staffId: staff.id });
    if (!paid.ok) throw new Error('confirm failed');
    expect(await memoryRepo.lookupPickup(paid.order.pickupToken!, STORE_ID)).toMatchObject({ status: 'ok', order: { id: placed.order.id } });
  });

  it('[32.2][AC-2] an invalid code, an unpaid order or the wrong store is refused without changing anything', async () => {
    const placed = await memoryRepo.placeOrder(order());
    if (!placed.ok) throw new Error(placed.message);
    expect(await memoryRepo.lookupPickup('000000', STORE_ID)).toEqual({ status: 'not_found' });
    const paid = await memoryRepo.confirmPayment({ orderId: placed.order.id, amount: placed.order.total, staffId: staff.id });
    if (!paid.ok) throw new Error('confirm failed');
    expect(await memoryRepo.redeemPickup(paid.order.pickupToken!, WAREHOUSE_ID, staff.id)).toEqual({ status: 'not_found' });
    expect((await memoryRepo.getOrder(placed.order.id))?.status).toBe('ready_for_pickup');
  });
});
