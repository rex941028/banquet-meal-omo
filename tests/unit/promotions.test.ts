import { beforeEach, describe, expect, it } from 'vitest';
import { memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { DEMO_MEMBERS } from '@/lib/data/seed';
import { computeQuote } from '@/lib/orders/pricing';
import { cartPromotion } from '@/lib/promotions/cart';
import { bestPromotion, describeHint, describePromotion, nextPromotionHint, type PromoLine } from '@/lib/promotions/rules';
import type { Promotion } from '@/types/domain';

const customer = DEMO_MEMBERS[0]!;
const staff = DEMO_MEMBERS[1]!;
const admin = DEMO_MEMBERS[2]!;
const now = new Date('2026-12-20T04:00:00Z');
const promo = (over: Partial<Promotion>): Promotion => ({
  id: over.id ?? 'p',
  title: 't',
  kind: 'spend_off',
  threshold: 1000,
  value: 100,
  giftProductId: null,
  giftName: null,
  giftQty: 1,
  category: null,
  startsAt: '2026-12-01T00:00:00Z',
  endsAt: '2027-01-01T00:00:00Z',
  isActive: true,
  ...over,
});
const soup: PromoLine = { productId: 'soup', unitPrice: 680, qty: 2, category: '湯品' };
const main: PromoLine = { productId: 'main', unitPrice: 580, qty: 1, category: '主菜' };
const gifts = (stock = 5) => ({ stock: () => stock, price: () => 520, name: () => '綠豆椪禮盒' });

beforeEach(() => resetMemoryStore());

describe('promotion rules (6.3)', () => {
  it('[6.3][AC-1] a cart over the threshold gets the discount, in whole TWD', () => {
    const r = bestPromotion([promo({ threshold: 1000, value: 100 })], [soup, main], now, gifts());
    expect(r.applied).toMatchObject({ discount: 100, gift: null });
    expect(computeQuote({ lines: [soup, main], pointsBalance: 0, usePoints: false, promotionDiscount: r.applied!.discount }).total).toBe(1840);
  });

  it('[6.3][AC-1] buy-N counts items of the category only', () => {
    const p = promo({ kind: 'qty_off', threshold: 3, value: 150, category: '湯品' });
    expect(bestPromotion([p], [soup, main], now, gifts()).applied).toBeNull();
    expect(bestPromotion([p], [{ ...soup, qty: 3 }, main], now, gifts()).applied?.discount).toBe(150);
  });

  it('[6.3][AC-1] below every threshold the cart shows how much is missing', () => {
    const ps = [promo({ id: 'a', title: '滿 3000 折 200', threshold: 3000, value: 200 }), promo({ id: 'b', title: '湯品 4 件折 150', kind: 'qty_off', threshold: 4, value: 150, category: '湯品' })];
    const hint = nextPromotionHint(ps, [soup, main], now)!;
    expect(hint).toMatchObject({ missing: 2 });
    expect(describeHint(hint)).toBe('再 2 件可享「湯品 4 件折 150」');
    expect(describeHint(nextPromotionHint([ps[0]!], [soup, main], now)!)).toBe('再買 NT$1,060 可享「滿 3000 折 200」');
    expect(nextPromotionHint(ps, [{ ...soup, qty: 5 }], now)).toBeNull();
  });

  it('[6.3][AC-2] of several promotions only the one worth most applies', () => {
    const ps = [
      promo({ id: 'a', threshold: 1000, value: 100 }),
      promo({ id: 'b', threshold: 1000, value: 300 }),
      promo({ id: 'c', kind: 'spend_gift', threshold: 1000, value: 0, giftProductId: 'gift', giftQty: 1 }),
    ];
    const r = bestPromotion(ps, [soup, main], now, gifts());
    expect(r.applied?.promotion.id).toBe('c');
    expect(r.applied?.gift).toEqual({ productId: 'gift', name: '綠豆椪禮盒', qty: 1 });
    // A tie goes to the discount.
    expect(bestPromotion([promo({ id: 'd', value: 520 }), ps[2]!], [soup, main], now, gifts()).applied?.promotion.id).toBe('d');
  });

  it('[6.3][AC-2] ended, future and paused promotions are not applied', () => {
    const ps = [
      promo({ id: 'ended', endsAt: '2026-12-20T03:59:59Z' }),
      promo({ id: 'future', startsAt: '2026-12-21T00:00:00Z' }),
      promo({ id: 'paused', isActive: false }),
    ];
    expect(bestPromotion(ps, [soup, main], now, gifts()).applied).toBeNull();
    expect(nextPromotionHint(ps, [main], now)).toBeNull();
  });

  it('[6.3][AC-3] a gift out of stock is not given, and the cart is told', () => {
    const g = promo({ id: 'g', title: '滿額贈', kind: 'spend_gift', threshold: 1000, value: 0, giftProductId: 'gift' });
    const r = bestPromotion([g, promo({ id: 'a', value: 100 })], [soup, main], now, gifts(0));
    expect(r.applied?.promotion.id).toBe('a');
    expect(r.giftShort?.id).toBe('g');
  });

  it('[6.3][AC-3] the total never goes below 0 and points are capped on the subtotal after the promotion', () => {
    const r = bestPromotion([promo({ threshold: 100, value: 99_999 })], [soup], now, gifts());
    expect(r.applied?.discount).toBe(1360);
    expect(computeQuote({ lines: [soup], pointsBalance: 500, usePoints: true, promotionDiscount: 1360 })).toMatchObject({ pointsUsed: 0, total: 0 });
    // 20% of (1,360 − 360) = 200, not 20% of 1,360 = 272.
    expect(computeQuote({ lines: [soup], pointsBalance: 500, usePoints: true, promotionDiscount: 360 })).toMatchObject({ pointsMax: 200, total: 800 });
  });

  it('[6.3][AC-1] describes each kind in plain words', () => {
    expect(describePromotion(promo({ threshold: 6000, value: 300 }))).toBe('全館滿 NT$6,000 折 NT$300');
    expect(describePromotion(promo({ kind: 'qty_off', threshold: 2, value: 150, category: '火鍋' }))).toBe('火鍋類任選 2 件折 NT$150');
    expect(describePromotion({ ...promo({ kind: 'spend_gift', threshold: 8000 }), giftName: '綠豆椪禮盒' })).toBe('全館滿 NT$8,000 送綠豆椪禮盒');
  });
});

describe('the cart itself can use up the gift (6.3 AC-3)', () => {
  const offers = [promo({ id: 'gift', kind: 'spend_gift', value: 0, giftProductId: 'dish' }), promo({ id: 'off', value: 50 })];
  const stock = [{ id: 'dish', name: '綠豆椪禮盒', price: 520, available: 3 }];
  const set = { id: 'set', price: 1000, category: '組合', bundleItems: [{ productId: 'dish', slug: 'dish', name: '綠豆椪禮盒', qty: 1 }] };
  const roast = { id: 'roast', price: 1000, category: '主菜' };
  const dish = { id: 'dish', price: 520, category: '烘焙' };

  it('[6.3][AC-3] counts what is inside a bundle', () => {
    expect(cartPromotion(offers, [{ product: set, qty: 2 }], stock, now)).toMatchObject({ applied: { promotion: { id: 'gift' } }, giftShort: null });
    expect(cartPromotion(offers, [{ product: set, qty: 3 }], stock, now)).toMatchObject({ applied: { promotion: { id: 'off' } }, giftShort: { id: 'gift' } });
    expect(cartPromotion(offers, [{ product: set, qty: 1 }, { product: dish, qty: 2 }], stock, now)).toMatchObject({ applied: { promotion: { id: 'off' } } });
  });

  it('[6.3][AC-3] counts the add-ons picked at checkout', () => {
    const cart = [{ product: roast, qty: 1 }];
    expect(cartPromotion(offers, cart, stock, now, [{ productId: 'dish', qty: 2 }]).applied?.promotion.id).toBe('gift');
    expect(cartPromotion(offers, cart, stock, now, [{ productId: 'dish', qty: 3 }])).toMatchObject({ applied: { promotion: { id: 'off' } }, giftShort: { id: 'gift' } });
  });

  // [cart, add-ons, the gift]: each leaves fewer than the 10 portions the gift needs.
  it.each([
    ['a bundle', [{ slug: 'ec-set-001', qty: 26 }], [], 'ec-mt-001'],
    ['add-ons', [{ slug: 'ec-sp-003', qty: 1 }], [{ slug: 'ec-rc-001', qty: 51 }], 'ec-rc-001'],
  ])('[6.3][AC-3] the order gets the promotion the checkout page showed when the gift goes to %s', async (_name, lines, addons, giftSlug) => {
    const running = { value: 0, giftSlug: null, giftQty: 1, category: null, startsAt: new Date(Date.now() - 1000).toISOString(), endsAt: '2099-01-01T00:00:00Z', staffId: admin.id };
    await memoryRepo.savePromotion({ ...running, title: '送 10 份', kind: 'spend_gift', threshold: 1000, giftSlug, giftQty: 10 });
    await memoryRepo.savePromotion({ ...running, title: '折 900', kind: 'spend_off', threshold: 1000, value: 900 });
    const products = await memoryRepo.listProducts();
    const find = (slug: string) => products.find((p) => p.slug === slug)!;
    const shown = cartPromotion(
      await memoryRepo.listPromotions(),
      lines.map((l) => ({ product: find(l.slug), qty: l.qty })),
      products,
      new Date(),
      addons.map((l) => ({ productId: find(l.slug).id, qty: l.qty })),
    );
    expect(shown).toMatchObject({ applied: { promotion: { title: '折 900' } }, giftShort: { title: '送 10 份' } });
    const res = await memoryRepo.placeOrder({ memberId: customer.id, lines, addons, usePoints: false });
    expect(res.ok && res.order).toMatchObject({ promotionTitle: '折 900', promotionDiscount: 900, gifts: [] });
  });
});

describe('demo data driver mirrors place_order and save_promotion', () => {
  it('[6.3][AC-1] an order over NT$6,000 gets NT$300 off automatically', async () => {
    const res = await memoryRepo.placeOrder({ memberId: customer.id, lines: [{ slug: 'ec-sp-004', qty: 2 }, { slug: 'ec-sp-002', qty: 1 }], usePoints: false });
    expect(res.ok && res.order).toMatchObject({ subtotal: 6040, promotionDiscount: 300, promotionTitle: '滿 NT$6,000 折 NT$300', total: 5740, gifts: [] });
  });

  it('[6.3][AC-2] an order over NT$8,000 gets the gift instead, held from stock', async () => {
    const before = (await memoryRepo.getProduct('ec-bakery-003'))!.available;
    const res = await memoryRepo.placeOrder({ memberId: customer.id, lines: [{ slug: 'ec-sp-004', qty: 3 }], usePoints: false });
    expect(res.ok && res.order).toMatchObject({ promotionDiscount: 0, total: 8040, gifts: [{ name: '豆沙團圓・綠豆椪禮盒（8入）', qty: 1 }] });
    expect((await memoryRepo.getProduct('ec-bakery-003'))!.available).toBe(before - 1);
  });

  it('[6.3][AC-1] only admins create promotions; shoppers see running ones only', async () => {
    const input = { title: '湯品滿 1000 折 100', kind: 'spend_off' as const, threshold: 1000, value: 100, giftSlug: null, giftQty: 1, category: '湯品', startsAt: new Date(Date.now() - 1000).toISOString(), endsAt: '2099-01-01T00:00:00Z' };
    await expect(memoryRepo.savePromotion({ ...input, staffId: staff.id })).rejects.toThrow('forbidden');
    expect(await memoryRepo.savePromotion({ ...input, threshold: 0, staffId: admin.id })).toMatchObject({ ok: false });
    const saved = await memoryRepo.savePromotion({ ...input, staffId: admin.id });
    expect(saved.ok).toBe(true);
    expect((await memoryRepo.listPromotions()).length).toBe(4);
    expect((await memoryRepo.listPromotions({ all: true })).length).toBe(5);
    if (saved.ok) await memoryRepo.setPromotionActive(saved.id, false, admin.id);
    expect((await memoryRepo.listPromotions()).length).toBe(3);
  });
});
