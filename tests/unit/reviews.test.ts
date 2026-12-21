import { beforeEach, describe, expect, it } from 'vitest';
import { authorLabel, checkReviewInput, summarize } from '@/lib/reviews/rules';
import { memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { DEMO_MEMBERS, STORE_ID } from '@/lib/data/seed';

const shopper = DEMO_MEMBERS[0]!;
const staff = DEMO_MEMBERS[1]!;
const admin = DEMO_MEMBERS[2]!;

describe('[21.3] review rules', () => {
  it('[21.3][AC-1] the average counts visible reviews to one decimal', () => {
    const s = summarize([
      { rating: 5, isHidden: false },
      { rating: 4, isHidden: false },
      { rating: 4, isHidden: false },
    ]);
    expect(s).toMatchObject({ count: 3, average: 4.3 });
    expect(s.byStars).toEqual({ 1: 0, 2: 0, 3: 0, 4: 2, 5: 1 });
    expect(summarize([]).average).toBeNull();
  });

  it('[21.3][AC-3] hidden reviews never count in the average', () => {
    expect(summarize([{ rating: 5, isHidden: false }, { rating: 1, isHidden: true }])).toMatchObject({ count: 1, average: 5 });
  });

  it('[21.3][AC-3] stars must be 1 to 5 and text at most 300 characters', () => {
    expect(checkReviewInput('5', '  好吃  ')).toEqual({ ok: true, rating: 5, body: '好吃' });
    expect(checkReviewInput('0', '')).toEqual({ ok: false, code: 'INVALID' });
    expect(checkReviewInput('3.5', '')).toEqual({ ok: false, code: 'INVALID' });
    expect(checkReviewInput(undefined, '')).toEqual({ ok: false, code: 'INVALID' });
    expect(checkReviewInput('4', '好'.repeat(300)).ok).toBe(true);
    expect(checkReviewInput('4', '好'.repeat(301))).toEqual({ ok: false, code: 'TOO_LONG' });
  });

  it('[21.3][AC-1] other people see a masked name', () => {
    expect(authorLabel('陳小美')).toBe('陳**');
    expect(authorLabel('  ')).toBe('顧客');
    expect(authorLabel(null)).toBe('顧客');
  });
});

describe('[21.3] demo data driver mirrors submit_review and moderate_review', () => {
  beforeEach(() => resetMemoryStore());

  async function order(pickUp: boolean) {
    const placed = await memoryRepo.placeOrder({ memberId: shopper.id, lines: [{ slug: 'ec-sp-003', qty: 1 }], usePoints: false });
    if (!placed.ok) throw new Error(placed.message);
    if (!pickUp) return placed.order;
    const paid = await memoryRepo.confirmPayment({ orderId: placed.order.id, amount: placed.order.total, staffId: staff.id });
    if (!paid.ok) throw new Error('confirm failed');
    await memoryRepo.redeemPickup(paid.order.pickupToken!, STORE_ID, staff.id);
    return placed.order;
  }

  it('[21.3][AC-1] a picked-up dish gets a review that shows on the product with the average', async () => {
    const o = await order(true);
    const productId = o.items[0]!.productId;
    const res = await memoryRepo.submitReview({ memberId: shopper.id, orderId: o.id, productId, rating: 5, body: ' 湯頭很濃 ' });
    expect(res).toMatchObject({ ok: true, created: true });
    const shown = await memoryRepo.listReviews({ productId });
    expect(shown).toHaveLength(1);
    expect(shown[0]).toMatchObject({ rating: 5, body: '湯頭很濃', authorLabel: '陳**', productSlug: 'ec-sp-003' });
    expect(summarize(shown).average).toBe(5);
  });

  it('[21.3][AC-2] an order not picked up, a dish not on it or someone else cannot review', async () => {
    const pending = await order(false);
    const productId = pending.items[0]!.productId;
    expect(await memoryRepo.submitReview({ memberId: shopper.id, orderId: pending.id, productId, rating: 5, body: '' })).toMatchObject({
      ok: false,
      code: 'NOT_PICKED_UP',
      message: '取貨後才能評價，謝謝你的耐心',
    });
    const done = await order(true);
    const other = (await memoryRepo.listProducts()).find((p) => p.slug === 'ec-sp-002')!;
    expect(await memoryRepo.submitReview({ memberId: shopper.id, orderId: done.id, productId: other.id, rating: 5, body: '' })).toMatchObject({ code: 'NOT_IN_ORDER' });
    expect(await memoryRepo.submitReview({ memberId: admin.id, orderId: done.id, productId, rating: 1, body: '' })).toMatchObject({ code: 'NOT_FOUND' });
    expect(await memoryRepo.listReviews({ includeHidden: true })).toEqual([]);
  });

  it('[21.3][AC-3] one review per order and dish, editable; too long refused; hidden ones stay hidden and drop out', async () => {
    const o = await order(true);
    const productId = o.items[0]!.productId;
    const first = await memoryRepo.submitReview({ memberId: shopper.id, orderId: o.id, productId, rating: 2, body: '普通' });
    const again = await memoryRepo.submitReview({ memberId: shopper.id, orderId: o.id, productId, rating: 4, body: '再吃一次覺得不錯' });
    expect(again).toMatchObject({ ok: true, created: false });
    expect(first.ok && again.ok && first.id === again.id).toBe(true);
    expect(await memoryRepo.submitReview({ memberId: shopper.id, orderId: o.id, productId, rating: 4, body: '好'.repeat(301) })).toMatchObject({ code: 'TOO_LONG' });
    expect((await memoryRepo.listReviews({ includeHidden: true })).map((r) => [r.rating, r.body])).toEqual([[4, '再吃一次覺得不錯']]);

    const id = first.ok ? first.id : '';
    await expect(memoryRepo.moderateReview({ id, hidden: true, reason: 'x', reply: '', staffId: shopper.id })).rejects.toThrow('forbidden');
    expect(await memoryRepo.moderateReview({ id, hidden: true, reason: '含不當字詞', reply: '謝謝你的回饋', staffId: admin.id })).toEqual({ ok: true });
    expect(await memoryRepo.listReviews({ productId })).toEqual([]);
    const mine = await memoryRepo.listReviews({ orderId: o.id, memberId: shopper.id, includeHidden: true });
    expect(mine[0]).toMatchObject({ isHidden: true, reply: '謝謝你的回饋' });
    await memoryRepo.submitReview({ memberId: shopper.id, orderId: o.id, productId, rating: 5, body: '再改' });
    expect((await memoryRepo.listReviews({ includeHidden: true }))[0]!.isHidden).toBe(true);
  });
});
