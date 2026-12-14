import { beforeEach, describe, expect, it } from 'vitest';
import { addMemoryLot, memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { DEMO_MEMBERS, SEED_PRODUCTS, STORE_ID, WAREHOUSE_ID } from '@/lib/data/seed';
import type { CreateOrderInput } from '@/types/contracts';

const shopper = DEMO_MEMBERS[0]!;
const staff = DEMO_MEMBERS[1]!;
const admin = DEMO_MEMBERS[2]!;
const address = { recipient: '陳小美', city: '新北市', district: '新莊區', line: '中正路 1 號' };
const order = (over: Partial<CreateOrderInput> = {}): CreateOrderInput => ({
  memberId: shopper.id,
  lines: [{ slug: 'dong-po-rou', qty: 1 }],
  channel: 'online',
  eventId: null,
  fulfillment: 'delivery',
  usePoints: false,
  paymentMethod: 'card',
  shippingAddress: address,
  ...over,
});

beforeEach(() => resetMemoryStore());

describe('demo data driver mirrors the database functions', () => {
  it('does not oversell the last portion (US-4.1)', async () => {
    const first = await memoryRepo.placeOrder(order());
    const second = await memoryRepo.placeOrder(order());
    expect(first.ok).toBe(true);
    expect(second).toMatchObject({ ok: false, code: 'OUT_OF_STOCK', remaining: 0 });
  });

  it('keeps pickup reservations out of the stock POS can sell', async () => {
    const hold = await memoryRepo.placeOrder(order({
      lines: [{ slug: 'fo-tiao-qiang', qty: 3 }],
      fulfillment: 'pickup',
      shippingAddress: null,
    }));
    expect(hold.ok).toBe(true);
    expect((await memoryRepo.getProduct('fo-tiao-qiang'))?.availableByLocation[STORE_ID]).toBe(1);

    const over = await memoryRepo.posSale([{ slug: 'fo-tiao-qiang', qty: 2 }], STORE_ID, null, staff.id);
    expect(over.ok).toBe(false);
    const sale = await memoryRepo.posSale([{ slug: 'fo-tiao-qiang', qty: 1 }], STORE_ID, null, staff.id);
    expect(sale.ok).toBe(true);
    expect((await memoryRepo.getProduct('fo-tiao-qiang'))?.availableByLocation[STORE_ID]).toBe(0);
    expect((await memoryRepo.listLots()).find((lot) => lot.id === 'lot-3')?.qty).toBe(3);
  });

  it('consumes the earliest reserved batch first when a delivery is paid', async () => {
    const held = await memoryRepo.placeOrder(order({ lines: [{ slug: 'fo-tiao-qiang', qty: 5 }] }));
    if (!held.ok) throw new Error(held.message);
    const paid = await memoryRepo.commitPayment({
      merchantTradeNo: held.order.number,
      tradeAmount: held.order.total,
      success: true,
      raw: {},
    });
    expect(paid).toMatchObject({ ok: true, order: { status: 'paid', expiresAt: null } });
    const lots = await memoryRepo.listLots();
    expect(lots.find((lot) => lot.id === 'lot-2')?.qty).toBe(0);
    expect(lots.find((lot) => lot.id === 'lot-1')?.qty).toBe(9);
  });

  it('records channel qr and applies the event discount (US-5.1, US-5.2)', async () => {
    const res = await memoryRepo.placeOrder(order({ eventId: 'ajie-xiaowen', channel: 'qr' }));
    expect(res.ok && res.order).toMatchObject({ channel: 'qr', discount: 100, total: 520 + 180 - 100 });
  });

  it('ignores an expired event discount but still sells (US-5.3)', async () => {
    const res = await memoryRepo.placeOrder(order({ eventId: 'zhihao-yijun' }));
    expect(res.ok && res.order.discount).toBe(0);
  });

  it('requires an address for delivery (US-3.3)', async () => {
    expect(await memoryRepo.placeOrder(order({ shippingAddress: null }))).toMatchObject({ ok: false, code: 'ADDRESS_REQUIRED' });
  });

  it('processes a payment notification once, then reports duplicates (US-3.5)', async () => {
    const res = await memoryRepo.placeOrder(order({ lines: [{ slug: 'fo-tiao-qiang', qty: 2 }], fulfillment: 'pickup', shippingAddress: null }));
    if (!res.ok) throw new Error(res.message);
    const n = { merchantTradeNo: res.order.number, tradeAmount: res.order.total, success: true, raw: {} };
    const a = await memoryRepo.commitPayment(n);
    const b = await memoryRepo.commitPayment(n);
    expect(a).toMatchObject({ ok: true, alreadyProcessed: false });
    expect(b).toMatchObject({ ok: true, alreadyProcessed: true });
    expect(a.ok && a.order.pickupToken).toMatch(/^\d{6}$/);
    expect(b.ok && b.order.pickupToken).toBe(a.ok && a.order.pickupToken);
    expect((await memoryRepo.listPointEntries(shopper.id)).filter((entry) => entry.orderId === res.order.id)).toHaveLength(1);
    expect((await memoryRepo.listNotifications(shopper.id)).filter((notice) => notice.orderId === res.order.id)).toHaveLength(1);
    const product = await memoryRepo.getProduct('fo-tiao-qiang');
    expect(product?.availableByLocation[STORE_ID]).toBe(2);
  });

  it('rejects a notification whose amount differs from the order', async () => {
    const res = await memoryRepo.placeOrder(order());
    if (!res.ok) throw new Error(res.message);
    expect(await memoryRepo.commitPayment({ merchantTradeNo: res.order.number, tradeAmount: 1, success: true, raw: {} })).toMatchObject({ ok: false, reason: 'AMOUNT_MISMATCH' });
  });

  it('releases expired holds and refunds points (US-3.6)', async () => {
    const res = await memoryRepo.placeOrder(order({ lines: [{ slug: 'fo-tiao-qiang', qty: 1 }], usePoints: true }));
    if (!res.ok) throw new Error(res.message);
    expect((await memoryRepo.getMember(shopper.id))?.points).toBe(120 - res.order.pointsUsed);
    const later = new Date(Date.now() + 31 * 60_000);
    expect(await memoryRepo.releaseExpired(later)).toBe(1);
    expect((await memoryRepo.getOrder(res.order.id))?.status).toBe('cancelled');
    expect((await memoryRepo.getMember(shopper.id))?.points).toBe(120);
  });

  it('redeems a pickup once and reports a second scan (US-6.2, US-6.3)', async () => {
    const res = await memoryRepo.placeOrder(order({ lines: [{ slug: 'yu-chi-geng', qty: 1 }], fulfillment: 'pickup', shippingAddress: null }));
    if (!res.ok) throw new Error(res.message);
    const paid = await memoryRepo.commitPayment({ merchantTradeNo: res.order.number, tradeAmount: res.order.total, success: true, raw: {} });
    if (!paid.ok) throw new Error('commit failed');
    const token = paid.order.pickupToken!;
    expect((await memoryRepo.redeemPickup(token, STORE_ID, staff.id)).status).toBe('ok');
    expect((await memoryRepo.redeemPickup(token, STORE_ID, staff.id)).status).toBe('already');
    expect((await memoryRepo.redeemPickup('000000', STORE_ID, staff.id)).status).toBe('not_found');
  });

  it('POS sale deducts store stock and credits points to the shared wallet (US-6.4, US-7.1)', async () => {
    const res = await memoryRepo.posSale([{ slug: 'hong-xun-mi-gao', qty: 2 }], STORE_ID, shopper.phone, staff.id);
    expect(res.ok).toBe(true);
    expect((await memoryRepo.getProduct('hong-xun-mi-gao'))?.availableByLocation[STORE_ID]).toBe(1);
    expect((await memoryRepo.getMember(shopper.id))?.points).toBe(120 + 17);
  });

  it('excludes expired lots from sellable stock and FEFO allocation while keeping them in admin lots', async () => {
    addMemoryLot({
      id: 'lot-expired',
      productId: SEED_PRODUCTS[2]!.id,
      locationId: WAREHOUSE_ID,
      lotNo: 'DPR-EXP',
      expiresOn: '2020-01-01',
      qty: 5,
    });
    expect((await memoryRepo.getProduct('dong-po-rou'))?.availableByLocation[WAREHOUSE_ID]).toBe(1);
    const lots = await memoryRepo.listLots();
    expect(lots.find((l) => l.id === 'lot-expired')?.qty).toBe(5);

    const over = await memoryRepo.placeOrder(order({ lines: [{ slug: 'dong-po-rou', qty: 2 }] }));
    expect(over).toMatchObject({ ok: false, code: 'OUT_OF_STOCK', remaining: 1 });

    const ok = await memoryRepo.placeOrder(order({ lines: [{ slug: 'dong-po-rou', qty: 1 }] }));
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    await memoryRepo.commitPayment({ merchantTradeNo: ok.order.number, tradeAmount: ok.order.total, success: true, raw: {} });
    const after = await memoryRepo.listLots();
    expect(after.find((l) => l.id === 'lot-expired')?.qty).toBe(5);
    expect(after.find((l) => l.id === 'lot-6')?.qty).toBe(0);
  });

  it('merges duplicate product slugs in placeOrder and posSale before checking stock', async () => {
    const overOrder = await memoryRepo.placeOrder(
      order({
        lines: [
          { slug: 'dong-po-rou', qty: 1 },
          { slug: 'dong-po-rou', qty: 1 },
        ],
      }),
    );
    expect(overOrder).toMatchObject({ ok: false, code: 'OUT_OF_STOCK', remaining: 1 });

    const okOrder = await memoryRepo.placeOrder(
      order({
        lines: [
          { slug: 'yu-chi-geng', qty: 1 },
          { slug: 'yu-chi-geng', qty: 2 },
        ],
      }),
    );
    expect(okOrder.ok).toBe(true);
    if (okOrder.ok) {
      expect(okOrder.order.items).toHaveLength(1);
      expect(okOrder.order.items[0]?.qty).toBe(3);
    }

    const overPos = await memoryRepo.posSale(
      [
        { slug: 'dong-po-rou', qty: 1 },
        { slug: 'dong-po-rou', qty: 1 },
      ],
      STORE_ID,
      null,
      staff.id,
    );
    expect(overPos.ok).toBe(false);
  });

  it('creates draft or ready products, preserves existing images, and rejects duplicate slugs', async () => {
    const draft = await memoryRepo.createProduct({
      slug: 'ba-bao-fan',
      name: '八寶飯',
      price: 420,
      servings: '6 人份',
      category: '甜點',
      description: '喜宴壓軸甜米糕',
      ingredients: ['糯米', '紅豆沙'],
      allergens: [],
      netWeightG: null,
      storage: '',
      shelfLifeDays: null,
      heating: ['電鍋蒸 15 分鐘'],
      imageUrl: 'data:image/png;base64,AAA=',
    });
    expect(draft.ok).toBe(true);
    if (draft.ok) {
      expect(draft.product).toMatchObject({
        slug: 'ba-bao-fan',
        status: 'draft',
        isActive: false,
        imageUrl: 'data:image/png;base64,AAA=',
      });
    }

    const dup = await memoryRepo.createProduct({
      slug: 'ba-bao-fan',
      name: '重複八寶飯',
      price: 420,
      servings: '6 人份',
      category: '甜點',
      description: '',
      ingredients: ['糯米'],
      allergens: ['無'],
      netWeightG: 600,
      storage: '冷凍 -18°C',
      shelfLifeDays: 180,
      heating: [],
    });
    expect(dup.ok).toBe(false);

    // Updating without imageUrl keeps the previous image; passing a new one replaces it.
    const kept = await memoryRepo.updateProduct('ba-bao-fan', {
      name: '古早味八寶飯',
      price: 450,
      servings: '6 人份',
      category: '甜點',
      description: '喜宴壓軸甜米糕',
      ingredients: ['糯米', '紅豆沙'],
      allergens: ['無'],
      netWeightG: 600,
      storage: '冷凍 -18°C',
      shelfLifeDays: 180,
      heating: ['電鍋蒸 15 分鐘'],
    });
    expect(kept.status).toBe('ready');
    expect(kept.imageUrl).toBe('data:image/png;base64,AAA=');

    const replaced = await memoryRepo.updateProduct('ba-bao-fan', {
      name: '古早味八寶飯',
      price: 450,
      servings: '6 人份',
      category: '甜點',
      description: '喜宴壓軸甜米糕',
      ingredients: ['糯米', '紅豆沙'],
      allergens: ['無'],
      netWeightG: 600,
      storage: '冷凍 -18°C',
      shelfLifeDays: 180,
      heating: ['電鍋蒸 15 分鐘'],
      imageUrl: '/images/products/ba-bao-fan.jpg',
    });
    expect(replaced.imageUrl).toBe('/images/products/ba-bao-fan.jpg');
  });

  it('creates inventory lots with audit logs, rejects trimmed duplicates, and keeps expired lots unsellable', async () => {
    const productId = SEED_PRODUCTS[2]!.id; // dong-po-rou (1 in warehouse)
    const added = await memoryRepo.createLot(
      {
        productId,
        locationId: WAREHOUSE_ID,
        lotNo: ' DPR-NEW01 ',
        expiresOn: '2028-01-01',
        qty: 4,
      },
      admin.id,
    );
    expect(added.ok).toBe(true);
    if (added.ok) {
      expect(added.lot.lotNo).toBe('DPR-NEW01');
    }
    expect((await memoryRepo.getProduct('dong-po-rou'))?.availableByLocation[WAREHOUSE_ID]).toBe(5);
    const adjustments = await memoryRepo.listAdjustments();
    expect(adjustments[0]).toMatchObject({ delta: 4, reason: '新批次入庫', actor: admin.displayName });

    const dup = await memoryRepo.createLot(
      {
        productId,
        locationId: WAREHOUSE_ID,
        lotNo: 'DPR-NEW01',
        expiresOn: '2028-02-01',
        qty: 2,
      },
      admin.id,
    );
    expect(dup.ok).toBe(false);

    const expired = await memoryRepo.createLot(
      {
        productId,
        locationId: WAREHOUSE_ID,
        lotNo: 'DPR-OLD01',
        expiresOn: '2020-01-01',
        qty: 7,
      },
      admin.id,
    );
    expect(expired.ok).toBe(true);
    expect((await memoryRepo.getProduct('dong-po-rou'))?.availableByLocation[WAREHOUSE_ID]).toBe(5);
  });

  it('cancels pending orders for owner or admin, rejects others, and restores stock and points', async () => {
    const placed = await memoryRepo.placeOrder(order({ lines: [{ slug: 'dong-po-rou', qty: 1 }], usePoints: true }));
    if (!placed.ok) throw new Error(placed.message);
    expect((await memoryRepo.getProduct('dong-po-rou'))?.availableByLocation[WAREHOUSE_ID]).toBe(0);
    expect((await memoryRepo.getMember(shopper.id))?.points).toBe(120 - placed.order.pointsUsed);

    const other = await memoryRepo.cancelOrder(placed.order.id, staff.id, false);
    expect(other.ok).toBe(false);

    const ok = await memoryRepo.cancelOrder(placed.order.id, shopper.id, false);
    expect(ok.ok).toBe(true);
    expect((await memoryRepo.getOrder(placed.order.id))?.status).toBe('cancelled');
    expect((await memoryRepo.getProduct('dong-po-rou'))?.availableByLocation[WAREHOUSE_ID]).toBe(1);
    expect((await memoryRepo.getMember(shopper.id))?.points).toBe(120);

    const again = await memoryRepo.cancelOrder(placed.order.id, admin.id, true);
    expect(again.ok).toBe(false);
  });

  it('refunds pre-handoff orders with restock, settles points, invalidates pickup redemption, and excludes event revenue', async () => {
    const baselineStats = (await memoryRepo.listEventStats()).find((s) => s.event.id === 'ajie-xiaowen')!;
    const placed = await memoryRepo.placeOrder(
      order({
        lines: [{ slug: 'fo-tiao-qiang', qty: 1 }],
        fulfillment: 'pickup',
        eventId: 'ajie-xiaowen',
        channel: 'qr',
        usePoints: true,
        shippingAddress: null,
      }),
    );
    if (!placed.ok) throw new Error(placed.message);
    const paid = await memoryRepo.commitPayment({
      merchantTradeNo: placed.order.number,
      tradeAmount: placed.order.total,
      success: true,
      raw: {},
    });
    if (!paid.ok) throw new Error('commit failed');
    const token = paid.order.pickupToken!;
    expect((await memoryRepo.getProduct('fo-tiao-qiang'))?.availableByLocation[STORE_ID]).toBe(3);

    const beforeStats = (await memoryRepo.listEventStats()).find((s) => s.event.id === 'ajie-xiaowen')!;
    expect(beforeStats.orders).toBe(baselineStats.orders + 1);

    const refund = await memoryRepo.refundOrder(placed.order.id, admin.id);
    expect(refund).toMatchObject({ ok: true, restocked: true });
    expect((await memoryRepo.getOrder(placed.order.id))?.status).toBe('refunded');
    expect((await memoryRepo.getProduct('fo-tiao-qiang'))?.availableByLocation[STORE_ID]).toBe(4);
    expect((await memoryRepo.getMember(shopper.id))?.points).toBe(120);
    expect((await memoryRepo.listAdjustments())[0]?.reason).toContain('退款回補');
    expect((await memoryRepo.redeemPickup(token, STORE_ID, staff.id)).status).toBe('not_ready');
    expect((await memoryRepo.refundOrder(placed.order.id, admin.id)).ok).toBe(false);

    const afterStats = (await memoryRepo.listEventStats()).find((s) => s.event.id === 'ajie-xiaowen')!;
    expect(afterStats.orders).toBe(baselineStats.orders);
    expect(afterStats.revenue).toBe(baselineStats.revenue);
  });

  it('refunds handed-off orders without restocking and clamps points clawback at zero, and supports getAdminOrder', async () => {
    const sale = await memoryRepo.posSale([{ slug: 'hong-xun-mi-gao', qty: 2 }], STORE_ID, shopper.phone, staff.id);
    if (!sale.ok) throw new Error(sale.message);
    // Spend all shopper points on another order so balance is lower than the 17 points earned from POS.
    const drain = await memoryRepo.placeOrder(order({ lines: [{ slug: 'fo-tiao-qiang', qty: 1 }], usePoints: true }));
    if (!drain.ok) throw new Error(drain.message);
    expect((await memoryRepo.getMember(shopper.id))?.points).toBe(0);

    const detail = await memoryRepo.getAdminOrder(sale.order.id);
    expect(detail).toMatchObject({ customerName: shopper.displayName, order: { id: sale.order.id } });
    expect(await memoryRepo.getAdminOrder('missing-id')).toBeNull();

    const beforeStock = (await memoryRepo.getProduct('hong-xun-mi-gao'))?.availableByLocation[STORE_ID];
    const refund = await memoryRepo.refundOrder(sale.order.id, admin.id);
    expect(refund).toMatchObject({ ok: true, restocked: false });
    expect((await memoryRepo.getProduct('hong-xun-mi-gao'))?.availableByLocation[STORE_ID]).toBe(beforeStock);
    expect((await memoryRepo.getMember(shopper.id))?.points).toBe(0);
  });

  it('looks up minimal member preview for POS and supports POS point redemption with 20% cap', async () => {
    expect(await memoryRepo.lookupPosMember(shopper.phone)).toEqual({ displayName: shopper.displayName, points: 120 });
    expect(await memoryRepo.lookupPosMember('0999000999')).toBeNull();

    // 紅蟳米糕 880 TWD -> 20% cap is 176, shopper has 120 -> redeems 120, pays 760, earns 7 -> balance 7.
    const redeemed = await memoryRepo.posSale([{ slug: 'hong-xun-mi-gao', qty: 1 }], STORE_ID, shopper.phone, staff.id, true);
    expect(redeemed.ok).toBe(true);
    if (redeemed.ok) {
      expect(redeemed.order).toMatchObject({ subtotal: 880, pointsUsed: 120, total: 760 });
    }
    expect((await memoryRepo.getMember(shopper.id))?.points).toBe(7);
    const ledger = (await memoryRepo.listPointEntries(shopper.id)).filter((e) => redeemed.ok && e.orderId === redeemed.order.id);
    expect(ledger.map((e) => e.delta).sort((a, b) => a - b)).toEqual([-120, 7]);

    // Guest POS sale with usePoints=true safely ignores points.
    const guest = await memoryRepo.posSale([{ slug: 'hong-xun-mi-gao', qty: 1 }], STORE_ID, null, staff.id, true);
    expect(guest.ok).toBe(true);
    if (guest.ok) {
      expect(guest.order).toMatchObject({ subtotal: 880, pointsUsed: 0, total: 880 });
    }
  });

  it('ships 9 active dishes spanning all four categories while keeping wu-liu-ju as draft', async () => {
    const active = await memoryRepo.listProducts();
    expect(active).toHaveLength(9);
    expect(new Set(active.map((p) => p.category))).toEqual(new Set(['湯品', '主食', '主菜', '甜點']));
    expect(active.some((p) => p.slug === 'wu-liu-ju')).toBe(false);
  });

  it('updates member display name and marks notifications as read per member idempotently', async () => {
    expect((await memoryRepo.updateMemberName(shopper.id, '   ')).ok).toBe(false);
    expect((await memoryRepo.updateMemberName(shopper.id, 'a'.repeat(21))).ok).toBe(false);
    expect((await memoryRepo.updateMemberName(shopper.id, '  小美姊  ')).ok).toBe(true);
    expect((await memoryRepo.getMember(shopper.id))?.displayName).toBe('小美姊');

    // Place and pay two orders to create two unread notifications for shopper.
    const o1 = await memoryRepo.placeOrder(order({ lines: [{ slug: 'yu-chi-geng', qty: 1 }] }));
    const o2 = await memoryRepo.placeOrder(order({ lines: [{ slug: 'gui-yuan-ba-bao-fan', qty: 1 }] }));
    if (!o1.ok || !o2.ok) throw new Error('order failed');
    await memoryRepo.commitPayment({ merchantTradeNo: o1.order.number, tradeAmount: o1.order.total, success: true, raw: {} });
    await memoryRepo.commitPayment({ merchantTradeNo: o2.order.number, tradeAmount: o2.order.total, success: true, raw: {} });

    const before = await memoryRepo.listNotifications(shopper.id);
    expect(before).toHaveLength(2);
    expect(before.every((n) => n.readAt === null)).toBe(true);

    // Another member cannot mark shopper's notification as read.
    await memoryRepo.markNotificationRead(staff.id, before[0]!.id);
    expect((await memoryRepo.listNotifications(shopper.id)).find((n) => n.id === before[0]!.id)?.readAt).toBeNull();

    // Marking one notification read sets readAt and stays idempotent.
    await memoryRepo.markNotificationRead(shopper.id, before[0]!.id);
    const afterOne = await memoryRepo.listNotifications(shopper.id);
    const firstReadAt = afterOne.find((n) => n.id === before[0]!.id)?.readAt;
    expect(firstReadAt).toBeTruthy();
    expect(afterOne.find((n) => n.id === before[1]!.id)?.readAt).toBeNull();

    await memoryRepo.markNotificationRead(shopper.id, before[0]!.id);
    expect((await memoryRepo.listNotifications(shopper.id)).find((n) => n.id === before[0]!.id)?.readAt).toBe(firstReadAt);

    // Mark all remaining notifications read.
    await memoryRepo.markAllNotificationsRead(shopper.id);
    const afterAll = await memoryRepo.listNotifications(shopper.id);
    expect(afterAll.every((n) => n.readAt !== null)).toBe(true);
    expect(afterAll.find((n) => n.id === before[0]!.id)?.readAt).toBe(firstReadAt);
  });

  it('seeds historical 14-day OMO orders, expiring-soon lot, and supports verified guest reviews', async () => {
    const seededOrders = await memoryRepo.listAllOrders({ limit: 50 });
    expect(seededOrders.length).toBeGreaterThanOrEqual(10);
    const summaries = await memoryRepo.listReviewSummaries();
    expect(Object.keys(summaries).length).toBeGreaterThanOrEqual(6);

    const foTiaoQiang = (await memoryRepo.getProduct('fo-tiao-qiang'))!;
    const dongPoRou = (await memoryRepo.getProduct('dong-po-rou'))!;
    const seededReviews = await memoryRepo.listProductReviews(foTiaoQiang.id);
    expect(seededReviews.length).toBeGreaterThanOrEqual(1);
    expect(seededReviews.some((r) => r.eventCoupleName === '阿傑 & 小雯')).toBe(true);

    // Place unpaid order -> review rejected.
    const unpaid = await memoryRepo.placeOrder(
      order({ lines: [{ slug: 'fo-tiao-qiang', qty: 1 }], eventId: 'ajie-xiaowen', channel: 'qr' }),
    );
    if (!unpaid.ok) throw new Error(unpaid.message);
    const rejPending = await memoryRepo.submitReview({
      orderId: unpaid.order.id,
      productId: foTiaoQiang.id,
      memberId: shopper.id,
      rating: 5,
      comment: '還沒付款想先偷評',
    });
    expect(rejPending.ok).toBe(false);

    // Commit payment -> valid review succeeds with masked author name and banquet event badge.
    await memoryRepo.commitPayment({
      merchantTradeNo: unpaid.order.number,
      tradeAmount: unpaid.order.total,
      success: true,
      raw: {},
    });

    // Wrong member rejected.
    const rejOther = await memoryRepo.submitReview({
      orderId: unpaid.order.id,
      productId: foTiaoQiang.id,
      memberId: staff.id,
      rating: 5,
      comment: '別人的訂單不能評',
    });
    expect(rejOther.ok).toBe(false);

    // Unpurchased dish in order rejected.
    const rejWrongDish = await memoryRepo.submitReview({
      orderId: unpaid.order.id,
      productId: dongPoRou.id,
      memberId: shopper.id,
      rating: 5,
      comment: '沒買這道菜',
    });
    expect(rejWrongDish.ok).toBe(false);

    // Valid submission creates review; re-submission updates instead of duplicating.
    const created = await memoryRepo.submitReview({
      orderId: unpaid.order.id,
      productId: foTiaoQiang.id,
      memberId: shopper.id,
      rating: 4,
      comment: '湯頭濃郁干貝很足',
    });
    expect(created.ok).toBe(true);
    if (created.ok) {
      expect(created.review.authorName).toBe('陳○美');
      expect(created.review.eventCoupleName).toBe('阿傑 & 小雯');
    }

    const updated = await memoryRepo.submitReview({
      orderId: unpaid.order.id,
      productId: foTiaoQiang.id,
      memberId: shopper.id,
      rating: 5,
      comment: '加熱後跟現場喜宴一樣好吃！',
    });
    expect(updated.ok).toBe(true);
    const orderReviews = await memoryRepo.listOrderReviews(unpaid.order.id);
    expect(orderReviews).toHaveLength(1);
    expect(orderReviews[0]?.rating).toBe(5);
    expect(orderReviews[0]?.comment).toBe('加熱後跟現場喜宴一樣好吃！');
  });

  it('implements §2 bank transfer Path A (no auto-cancel on 24h expiry, idempotent staff cancel)', async () => {
    const beforeStoreStock = (await memoryRepo.getProduct('fo-tiao-qiang'))!.availableByLocation[STORE_ID]!;
    const placed = await memoryRepo.placeOrder(
      order({
        lines: [{ slug: 'fo-tiao-qiang', qty: 2 }],
        fulfillment: 'pickup',
        paymentMethod: 'bank_transfer',
        shippingAddress: null,
      }),
    );
    if (!placed.ok) throw new Error(placed.message);
    expect((await memoryRepo.getProduct('fo-tiao-qiang'))?.availableByLocation[STORE_ID]).toBe(beforeStoreStock - 2);

    // Even when 24h expires, releaseExpired & listMemberOrders must NOT auto-cancel bank_transfer orders.
    const expired = await memoryRepo.releaseExpired(new Date(Date.now() + 25 * 60 * 60 * 1000));
    expect(expired).toBe(0);
    expect((await memoryRepo.getOrder(placed.order.id))?.status).toBe('pending_payment');
    expect((await memoryRepo.getProduct('fo-tiao-qiang'))?.availableByLocation[STORE_ID]).toBe(beforeStoreStock - 2);

    // Staff manually cancels once -> hold released once; retry is idempotent.
    const cancel1 = await memoryRepo.staffCancelTransferOrder(placed.order.id, staff.id, '逾期未匯款');
    expect(cancel1).toEqual({ ok: true, already: false });
    expect((await memoryRepo.getOrder(placed.order.id))?.status).toBe('cancelled');
    expect((await memoryRepo.getProduct('fo-tiao-qiang'))?.availableByLocation[STORE_ID]).toBe(beforeStoreStock);

    const cancel2 = await memoryRepo.staffCancelTransferOrder(placed.order.id, staff.id);
    expect(cancel2).toEqual({ ok: true, already: true });
    expect((await memoryRepo.getProduct('fo-tiao-qiang'))?.availableByLocation[STORE_ID]).toBe(beforeStoreStock);

    // Confirming an already-cancelled order is refused (mutual exclusion).
    const confirmAfterCancel = await memoryRepo.confirmBankTransfer(placed.order.id, staff.id);
    expect(confirmAfterCancel.ok).toBe(false);
  });

  it('implements §2 bank transfer Path B (voucher issued without physical deduction; pickup deducts atomically)', async () => {
    const yuChiGengId = (await memoryRepo.getProduct('yu-chi-geng'))!.id;
    const beforeStoreLotsQty = (await memoryRepo.listLots())
      .filter((l) => l.locationId === STORE_ID && l.productId === yuChiGengId)
      .reduce((s, l) => s + l.qty, 0);

    const placed = await memoryRepo.placeOrder(
      order({
        lines: [{ slug: 'yu-chi-geng', qty: 2 }],
        fulfillment: 'pickup',
        paymentMethod: 'bank_transfer',
        shippingAddress: null,
      }),
    );
    if (!placed.ok) throw new Error(placed.message);

    // Confirm transfer -> issues unique voucher idempotently, keeps physical qty unchanged!
    const c1 = await memoryRepo.confirmBankTransfer(placed.order.id, staff.id, '已核對末五碼');
    expect(c1).toMatchObject({ ok: true, already: false });
    if (!c1.ok) throw new Error(c1.message);
    expect(c1.voucherCode).toMatch(/^PK-\d{6}$/);

    const c2 = await memoryRepo.confirmBankTransfer(placed.order.id, staff.id);
    expect(c2).toEqual({ ok: true, already: true, voucherCode: c1.voucherCode });

    const cancelAfterConfirm = await memoryRepo.staffCancelTransferOrder(placed.order.id, staff.id);
    expect(cancelAfterConfirm.ok).toBe(false);

    const wallet = await memoryRepo.listMemberVouchers(shopper.id);
    expect(wallet.some((v) => v.code === c1.voucherCode && v.status === 'active')).toBe(true);

    // Physical store lot qty is STILL untouched until pickup redemption!
    const midStoreLotsQty = (await memoryRepo.listLots())
      .filter((l) => l.locationId === STORE_ID && l.productId === yuChiGengId)
      .reduce((s, l) => s + l.qty, 0);
    expect(midStoreLotsQty).toBe(beforeStoreLotsQty);

    // Missing temperature check or invalid lot must reject without deducting physical stock or marking voucher used.
    const badTemp = await memoryRepo.redeemPickup(c1.voucherCode!, STORE_ID, staff.id, { lotNo: 'YCG-S01', tempOk: false });
    expect(badTemp.status).toBe('invalid_temp');
    const badLot = await memoryRepo.redeemPickup(c1.voucherCode!, STORE_ID, staff.id, { lotNo: 'NO-SUCH-LOT', tempOk: true });
    expect(badLot.status).toBe('invalid_lot');

    // Valid temp + valid lot -> atomically deducts physical qty, clears reservation, marks voucher used.
    const okRedeem = await memoryRepo.redeemPickup(c1.voucherCode!, STORE_ID, staff.id, { lotNo: 'YCG-S01', tempOk: true });
    expect(okRedeem.status).toBe('ok');
    const afterStoreLotsQty = (await memoryRepo.listLots())
      .filter((l) => l.locationId === STORE_ID && l.productId === yuChiGengId)
      .reduce((s, l) => s + l.qty, 0);
    expect(afterStoreLotsQty).toBe(beforeStoreLotsQty - 2);

    // Second scan is refused as already used.
    const secondRedeem = await memoryRepo.redeemPickup(c1.voucherCode!, STORE_ID, staff.id, { lotNo: 'YCG-S01', tempOk: true });
    expect(secondRedeem.status).toBe('already');
  });

  it('refunds confirmed bank_transfer pickup order by clearing reservations without inflating lot.qty and voids voucher', async () => {
    const yuChiGengId = (await memoryRepo.getProduct('yu-chi-geng'))!.id;
    const beforeStoreLotsQty = (await memoryRepo.listLots())
      .filter((l) => l.locationId === STORE_ID && l.productId === yuChiGengId)
      .reduce((s, l) => s + l.qty, 0);

    const placed = await memoryRepo.placeOrder(
      order({
        lines: [{ slug: 'yu-chi-geng', qty: 2 }],
        fulfillment: 'pickup',
        paymentMethod: 'bank_transfer',
        shippingAddress: null,
      }),
    );
    if (!placed.ok) throw new Error(placed.message);

    const confirmed = await memoryRepo.confirmBankTransfer(placed.order.id, staff.id);
    if (!confirmed.ok) throw new Error(confirmed.message);

    const refunded = await memoryRepo.refundOrder(placed.order.id, admin.id);
    expect(refunded.ok).toBe(true);

    // Physical store lot qty must NOT be inflated above original qty!
    const afterStoreLotsQty = (await memoryRepo.listLots())
      .filter((l) => l.locationId === STORE_ID && l.productId === yuChiGengId)
      .reduce((s, l) => s + l.qty, 0);
    expect(afterStoreLotsQty).toBe(beforeStoreLotsQty);

    // Reservation must be released so availability is restored.
    expect((await memoryRepo.getProduct('yu-chi-geng'))?.availableByLocation[STORE_ID]).toBe(beforeStoreLotsQty);

    // Active pickup voucher must be voided.
    const wallet = await memoryRepo.listMemberVouchers(shopper.id);
    expect(wallet.find((v) => v.orderId === placed.order.id)?.status).toBe('void');
  });

  it('guards confirmBankTransfer and staffCancelTransferOrder against non-bank_transfer orders and stays idempotent in preparing', async () => {
    const cardOrder = await memoryRepo.placeOrder(order({ paymentMethod: 'card' }));
    if (!cardOrder.ok) throw new Error(cardOrder.message);

    const badConfirm = await memoryRepo.confirmBankTransfer(cardOrder.order.id, staff.id);
    expect(badConfirm.ok).toBe(false);
    const badCancel = await memoryRepo.staffCancelTransferOrder(cardOrder.order.id, staff.id);
    expect(badCancel.ok).toBe(false);

    const btDelivery = await memoryRepo.placeOrder(order({ lines: [{ slug: 'yu-chi-geng', qty: 1 }], paymentMethod: 'bank_transfer' }));
    if (!btDelivery.ok) throw new Error(btDelivery.message);
    const c1 = await memoryRepo.confirmBankTransfer(btDelivery.order.id, staff.id);
    expect(c1).toMatchObject({ ok: true, already: false });

    await memoryRepo.advanceOrder(btDelivery.order.id, 'preparing');
    const c2 = await memoryRepo.confirmBankTransfer(btDelivery.order.id, staff.id);
    expect(c2).toMatchObject({ ok: true, already: true });
  });

  it('does not fall back RD-xxxxxx code to PK-xxxxxx pickup order', async () => {
    const placed = await memoryRepo.placeOrder(
      order({
        lines: [{ slug: 'yu-chi-geng', qty: 1 }],
        fulfillment: 'pickup',
        paymentMethod: 'bank_transfer',
        shippingAddress: null,
      }),
    );
    if (!placed.ok) throw new Error(placed.message);
    const confirmed = await memoryRepo.confirmBankTransfer(placed.order.id, staff.id);
    if (!confirmed.ok || !confirmed.voucherCode) throw new Error('confirm failed');

    const digits = confirmed.voucherCode.replace(/^PK-/, '');
    const res = await memoryRepo.redeemPickup(`RD-${digits}`, STORE_ID, staff.id);
    expect(res.status).toBe('not_found');
  });

  it('enforces pickup slot quota and releases it idempotently on cancel or pre-handoff refund (31.7 #18, 31.5 #26)', async () => {
    const fullRes = await memoryRepo.placeOrder(
      order({
        lines: [{ slug: 'yu-chi-geng', qty: 1 }],
        fulfillment: 'pickup',
        paymentMethod: 'bank_transfer',
        shippingAddress: null,
        pickupSlotId: 'slot-today-eve',
      }),
    );
    expect(fullRes).toMatchObject({ ok: false, code: 'SLOT_FULL' });

    const okRes = await memoryRepo.placeOrder(
      order({
        lines: [{ slug: 'yu-chi-geng', qty: 1 }],
        fulfillment: 'pickup',
        paymentMethod: 'bank_transfer',
        shippingAddress: null,
        pickupSlotId: 'slot-tomorrow-eve',
      }),
    );
    if (!okRes.ok) throw new Error(okRes.message);
    expect(okRes.order.pickupSlotLabel).toBe('明日晚間 17:30–19:30');

    const secondFull = await memoryRepo.placeOrder(
      order({
        lines: [{ slug: 'yu-chi-geng', qty: 1 }],
        fulfillment: 'pickup',
        paymentMethod: 'bank_transfer',
        shippingAddress: null,
        pickupSlotId: 'slot-tomorrow-eve',
      }),
    );
    expect(secondFull).toMatchObject({ ok: false, code: 'SLOT_FULL' });

    // Cancel releases slot quota once
    expect((await memoryRepo.cancelOrder(okRes.order.id, shopper.id, false)).ok).toBe(true);
    const slotsAfterCancel = await memoryRepo.listPickupSlots(STORE_ID);
    const eveSlot = slotsAfterCancel.find((s) => s.id === 'slot-tomorrow-eve')!;
    expect(eveSlot.reserved).toBe(5);

    // Re-order, confirm transfer, then refund pre-handoff -> also releases slot quota
    const okRes2 = await memoryRepo.placeOrder(
      order({
        lines: [{ slug: 'yu-chi-geng', qty: 1 }],
        fulfillment: 'pickup',
        paymentMethod: 'bank_transfer',
        shippingAddress: null,
        pickupSlotId: 'slot-tomorrow-eve',
      }),
    );
    if (!okRes2.ok) throw new Error(okRes2.message);
    await memoryRepo.confirmBankTransfer(okRes2.order.id, staff.id);
    await memoryRepo.refundOrder(okRes2.order.id, admin.id);
    const slotsAfterRefund = await memoryRepo.listPickupSlots(STORE_ID);
    expect(slotsAfterRefund.find((s) => s.id === 'slot-tomorrow-eve')?.reserved).toBe(5);
  });

  it('blocks publishing products with zero stock, invalid price, or expired-only lots (31.8 #38)', async () => {
    await memoryRepo.updateProduct('wu-liu-ju', {
      name: '五柳枝',
      price: 760,
      servings: '4 人份',
      category: '主菜',
      description: '炸魚淋上五色蔬菜糖醋醬。',
      ingredients: ['鱸魚', '紅蘿蔔'],
      allergens: ['魚類'],
      netWeightG: 900,
      storage: '冷凍 −18°C 以下保存',
      shelfLifeDays: 180,
      heating: ['加熱後享用'],
    });
    const zeroStock = await memoryRepo.setProductActive('wu-liu-ju', true);
    expect(zeroStock.ok).toBe(false);

    // Expired lot alone must still block publishing
    addMemoryLot({
      id: 'wlj-exp',
      productId: SEED_PRODUCTS[4]!.id,
      locationId: STORE_ID,
      lotNo: 'WLJ-EXP',
      expiresOn: '2020-01-01',
      qty: 3,
    });
    const expiredOnly = await memoryRepo.setProductActive('wu-liu-ju', true);
    expect(expiredOnly.ok).toBe(false);

    // Non-expired lot allows publishing
    await memoryRepo.createLot(
      {
        productId: SEED_PRODUCTS[4]!.id,
        locationId: STORE_ID,
        lotNo: 'WLJ-OK1',
        expiresOn: '2099-12-31',
        qty: 5,
        origin: '台灣嘉義布袋',
        supplier: '良心水產',
      },
      admin.id,
    );
    const published = await memoryRepo.setProductActive('wu-liu-ju', true);
    expect(published.ok).toBe(true);
  });

  it('returns public lot provenance without exposing internal stock qty (12.10 #45)', async () => {
    const trace = await memoryRepo.getLotTrace('FTQ-A01');
    expect(trace).not.toBeNull();
    expect(trace?.lotNo).toBe('FTQ-A01');
    expect(trace?.origin).toBeTruthy();
    expect(trace?.supplier).toBeTruthy();
    expect(trace?.product.slug).toBe('fo-tiao-qiang');
    expect('qty' in (trace as unknown as Record<string, unknown>)).toBe(false);
    expect(await memoryRepo.getLotTrace('NO-SUCH-LOT')).toBeNull();
  });

  it('releases pickup slot idempotently on staffCancelTransferOrder and deactivates product if price becomes 0', async () => {
    const placed = await memoryRepo.placeOrder(
      order({
        lines: [{ slug: 'yu-chi-geng', qty: 1 }],
        fulfillment: 'pickup',
        paymentMethod: 'bank_transfer',
        shippingAddress: null,
        pickupSlotId: 'slot-tomorrow-eve',
      }),
    );
    if (!placed.ok) throw new Error(placed.message);
    expect((await memoryRepo.listPickupSlots(STORE_ID)).find((s) => s.id === 'slot-tomorrow-eve')?.reserved).toBe(6);

    await memoryRepo.staffCancelTransferOrder(placed.order.id, staff.id, '逾期取消');
    await memoryRepo.staffCancelTransferOrder(placed.order.id, staff.id, '重複呼叫');
    expect((await memoryRepo.listPickupSlots(STORE_ID)).find((s) => s.id === 'slot-tomorrow-eve')?.reserved).toBe(5);

    const updated = await memoryRepo.updateProduct('fo-tiao-qiang', {
      name: '佛跳牆',
      price: 0,
      servings: '4–6 人份',
      category: '湯品',
      description: '干貝、鮑魚、豬腳與芋頭慢燉。',
      ingredients: ['豬腳', '芋頭'],
      allergens: ['甲殼類'],
      netWeightG: 1800,
      storage: '冷凍 −18°C 以下保存',
      shelfLifeDays: 365,
      heating: ['加熱至沸騰'],
    });
    expect(updated.isActive).toBe(false);
  });
});
