import { beforeEach, describe, expect, it } from 'vitest';
import { memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { DEMO_MEMBERS } from '@/lib/data/seed';
import { addonSplit } from '@/lib/bundles/rules';
import { couponDiscountFor } from '@/lib/coupons/rules';
import { computeQuote } from '@/lib/orders/pricing';
import { cartPromotion } from '@/lib/promotions/cart';
import fixture from '../fixtures/pricing-cases.json';

// The checkout preview, worked out the way app/(shop)/checkout does. The same
// carts go through place_order in supabase/tests/pricing-parity.mjs.
beforeEach(() => resetMemoryStore());

describe('checkout preview matches the priced carts that place_order is checked against', () => {
  it.each(fixture.cases)('$name', async (c) => {
    const now = new Date();
    const products = await memoryRepo.listProducts();
    const offers = await memoryRepo.listAddonOffers();
    const wallet = await memoryRepo.listMemberCoupons(DEMO_MEMBERS[0]!.id);
    const lines = c.lines.map((l) => ({ product: products.find((p) => p.slug === l.slug)!, qty: l.qty }));
    const priced = lines.map((l) => ({ unitPrice: l.product.price, qty: l.qty, category: l.product.category }));
    const addons = c.addons.map((l) => {
      const offer = offers.find((o) => o.slug === l.slug)!;
      return { unitPrice: offer.price, qty: l.qty, saving: addonSplit(l.qty, offer, offer.price).saving };
    });
    const coupon = wallet.find((mc) => mc.coupon.code === c.coupon);

    const quote = computeQuote({
      lines: [...priced, ...addons],
      pointsBalance: c.points,
      usePoints: c.usePoints,
      promotionDiscount: cartPromotion(await memoryRepo.listPromotions(), lines, products, now).applied?.discount ?? 0,
      addonDiscount: addons.reduce((sum, a) => sum + a.saving, 0),
      discount: coupon ? couponDiscountFor(coupon, priced, now) : 0,
    });
    expect(quote).toMatchObject(c.expected);
  });
});
