import { beforeEach, describe, expect, it } from 'vitest';
import { memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { DEMO_MEMBERS } from '@/lib/data/seed';
import { addonSplit, bundleAvailable, hasMainProduct } from '@/lib/bundles/rules';
import { computeQuote } from '@/lib/orders/pricing';

const customer = DEMO_MEMBERS[0]!;
const staff = DEMO_MEMBERS[1]!;
const admin = DEMO_MEMBERS[2]!;

beforeEach(() => resetMemoryStore());

describe('bundle and add-on rules (US-12.2)', () => {
  it('[補充][US-12.2][AC-1] a bundle has what its scarcest component allows', () => {
    const free: Record<string, number> = { a: 10, b: 7, c: 3 };
    expect(bundleAvailable([{ productId: 'a', qty: 1 }, { productId: 'b', qty: 2 }], (id) => free[id]!)).toBe(3);
    expect(bundleAvailable([{ productId: 'a', qty: 1 }, { productId: 'c', qty: 4 }], (id) => free[id]!)).toBe(0);
    expect(bundleAvailable([], () => 5)).toBe(0);
  });

  it('[補充][US-12.2][AC-3] units over the limit are charged at the normal price', () => {
    expect(addonSplit(3, { addonPrice: 299, maxQty: 2 }, 420)).toEqual({ addonUnits: 2, fullUnits: 1, saving: 242 });
    expect(addonSplit(1, { addonPrice: 299, maxQty: 2 }, 420)).toEqual({ addonUnits: 1, fullUnits: 0, saving: 121 });
    // The saving is taken off before points: 20% of what is left after it.
    expect(computeQuote({ lines: [{ unitPrice: 420, qty: 3 }], pointsBalance: 999, usePoints: true, addonDiscount: 242 })).toMatchObject({
      subtotal: 1260,
      addonDiscount: 242,
      pointsMax: 203,
      total: 1260 - 242 - 203,
    });
  });

  it('[補充][US-12.2][AC-3] an add-on needs a main product', () => {
    const addons = new Set(['ec-rc-001']);
    expect(hasMainProduct([], addons)).toBe(false);
    expect(hasMainProduct(['ec-rc-001'], addons)).toBe(false);
    expect(hasMainProduct(['ec-rc-001', 'ec-mt-002'], addons)).toBe(true);
  });
});

describe('demo data driver mirrors place_order for bundles and add-ons', () => {
  it('[補充][US-12.2][AC-1] the bundle is charged at its price, lists its contents and holds each component', async () => {
    const before = (await memoryRepo.getProduct('ec-sp-001'))!.available;
    const bundle = (await memoryRepo.getProduct('ec-set-001'))!;
    expect(bundle.bundleItems?.map((b) => b.slug)).toEqual(['ec-sp-001', 'ec-mt-001', 'ec-rc-002']);
    const res = await memoryRepo.placeOrder({ memberId: customer.id, lines: [{ slug: 'ec-set-001', qty: 2 }], usePoints: false });
    expect(res.ok && res.order).toMatchObject({ subtotal: 3160, total: 3160 });
    expect(res.ok && res.order.items[0]!.components).toEqual([
      { name: '步步高升・筍乾中封肉', qty: 1 },
      { name: '珠圓玉潤・招牌油飯', qty: 1 },
      { name: '雪中送炭・溫補花膠雞湯', qty: 1 },
    ]);
    expect((await memoryRepo.getProduct('ec-sp-001'))!.available).toBe(before - 2);
    expect((await memoryRepo.getProduct('ec-set-001'))!.available).toBe(bundle.available - 2);
  });

  it('[補充][US-12.2][AC-2] a bundle with a sold-out component is sold out and refused, holding nothing', async () => {
    // Buy every 魚翅羹 at the store.
    const left = (await memoryRepo.getProduct('ec-sp-003'))!.available;
    expect((await memoryRepo.placeOrder({ memberId: customer.id, lines: [{ slug: 'ec-sp-003', qty: left }], usePoints: false })).ok).toBe(true);
    expect((await memoryRepo.getProduct('ec-set-002'))!.available).toBe(0);
    const before = (await memoryRepo.getProduct('ec-sp-002'))!.available;
    const res = await memoryRepo.placeOrder({ memberId: customer.id, lines: [{ slug: 'ec-set-002', qty: 1 }], usePoints: false });
    expect(res).toMatchObject({ ok: false, code: 'OUT_OF_STOCK', slug: 'ec-set-002', remaining: 0 });
    expect((await memoryRepo.getProduct('ec-sp-002'))!.available).toBe(before);
  });

  it('[補充][US-12.2][AC-3] add-ons are priced up to the limit and need a main product', async () => {
    const res = await memoryRepo.placeOrder({
      memberId: customer.id,
      lines: [{ slug: 'ec-mt-002', qty: 1 }],
      addons: [{ slug: 'ec-rc-001', qty: 3 }],
      usePoints: false,
    });
    expect(res.ok && res.order).toMatchObject({ subtotal: 480 + 1260, addonDiscount: 242, total: 480 + 1260 - 242 });
    expect(res.ok && res.order.items.find((i) => i.name.includes('迷你粽'))).toMatchObject({ qty: 3, addonQty: 2 });
    expect(await memoryRepo.placeOrder({ memberId: customer.id, lines: [{ slug: 'ec-rc-003', qty: 1 }], addons: [{ slug: 'ec-rc-001', qty: 1 }], usePoints: false })).toMatchObject({
      ok: false,
      code: 'ADDON_NEEDS_MAIN',
    });
    expect(await memoryRepo.placeOrder({ memberId: customer.id, lines: [{ slug: 'ec-mt-002', qty: 1 }], addons: [{ slug: 'ec-mt-003', qty: 1 }], usePoints: false })).toMatchObject({
      ok: false,
      code: 'ADDON_INVALID',
    });
  });

  it('[補充][US-12.2][AC-3] the same add-on on several lines shares one limit', async () => {
    const res = await memoryRepo.placeOrder({
      memberId: customer.id,
      lines: [{ slug: 'ec-mt-002', qty: 1 }],
      addons: [{ slug: 'ec-rc-001', qty: 3 }, { slug: 'ec-rc-003', qty: 1 }, { slug: 'ec-rc-001', qty: -1 }, { slug: 'ec-rc-001', qty: 1 }],
      usePoints: false,
    });
    expect(res.ok && res.order).toMatchObject({ subtotal: 480 + 4 * 420 + 360, addonDiscount: 242 + 111, total: 480 + 4 * 420 + 360 - 353 });
    expect(res.ok && res.order.items.filter((i) => i.name.includes('迷你粽'))).toMatchObject([{ qty: 4, addonQty: 2 }]);
  });

  it('[補充][US-12.2][AC-3] only admins set add-on offers, below the normal price', async () => {
    const offer = { slug: 'ec-mt-003', addonPrice: 400, maxQty: 1, isActive: true };
    await expect(memoryRepo.saveAddonOffer({ ...offer, staffId: staff.id })).rejects.toThrow('forbidden');
    expect(await memoryRepo.saveAddonOffer({ ...offer, addonPrice: 9999, staffId: admin.id })).toMatchObject({ ok: false });
    expect(await memoryRepo.saveAddonOffer({ ...offer, slug: 'ec-set-001', staffId: admin.id })).toEqual({ ok: false, message: '組合套餐不能設為加購品' });
    expect(await memoryRepo.saveAddonOffer({ ...offer, staffId: admin.id })).toEqual({ ok: true });
    expect((await memoryRepo.listAddonOffers()).map((o) => o.slug)).toContain('ec-mt-003');
    await memoryRepo.saveAddonOffer({ ...offer, isActive: false, staffId: admin.id });
    expect((await memoryRepo.listAddonOffers()).map((o) => o.slug)).not.toContain('ec-mt-003');
  });
});
