import { beforeEach, describe, expect, it } from 'vitest';
import { memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { DEMO_MEMBERS } from '@/lib/data/seed';
import { couponBlock, couponDiscount, couponDiscountFor, describeCouponTerms, describeCouponValue } from '@/lib/coupons/rules';
import { computeQuote } from '@/lib/orders/pricing';
import type { CreateOrderInput } from '@/types/contracts';
import type { MemberCoupon } from '@/types/domain';

const shopper = DEMO_MEMBERS[0]!;
const staff = DEMO_MEMBERS[1]!;
const admin = DEMO_MEMBERS[2]!;
const now = new Date('2026-12-20T00:00:00.000Z');
const wallet = (over: Partial<MemberCoupon['coupon']> = {}, status: MemberCoupon['status'] = 'available'): MemberCoupon => ({
  id: 'mc',
  memberId: shopper.id,
  status,
  orderId: status === 'used' ? 'o' : null,
  grantedAt: '2026-12-01T00:00:00.000Z',
  usedAt: null,
  coupon: {
    id: 'c',
    code: 'WELCOME100',
    title: 'NT$100',
    kind: 'amount',
    value: 100,
    maxDiscount: null,
    minSubtotal: 1000,
    category: null,
    startsAt: '2026-12-01T00:00:00.000Z',
    endsAt: '2027-01-01T00:00:00.000Z',
    isActive: true,
    ...over,
  },
});
const soup = { unitPrice: 1280, qty: 1, category: '湯品' };
const main = { unitPrice: 780, qty: 2, category: '主菜' };

const codeOf = async (code: string) => (await memoryRepo.listMemberCoupons(shopper.id)).find((c) => c.coupon.code === code)!.id;
const order = (over: Partial<CreateOrderInput> = {}): CreateOrderInput => ({
  memberId: shopper.id,
  lines: [{ slug: 'ec-sp-003', qty: 1 }],
  usePoints: false,
  ...over,
});

beforeEach(() => resetMemoryStore());

describe('coupon rules (21.2, 21.15)', () => {
  it('[21.2][AC-1] describes value, threshold and scope', () => {
    expect(describeCouponValue(wallet().coupon)).toBe('折 NT$100');
    expect(describeCouponValue({ kind: 'percent', value: 10, maxDiscount: 300 })).toBe('9 折（最多折 NT$300）');
    expect(describeCouponTerms({ minSubtotal: 1000, category: '主菜' })).toBe('消費滿 NT$1,000・限主菜類商品');
  });

  it('[21.15][AC-1] a category coupon only discounts its items, within its cap', () => {
    expect(couponDiscountFor(wallet({ kind: 'percent', value: 10, maxDiscount: 300, minSubtotal: 0, category: '主菜' }), [soup, main], now)).toBe(156);
    expect(couponDiscount({ kind: 'percent', value: 50, maxDiscount: 300 }, 1560)).toBe(300);
    expect(couponDiscount({ kind: 'amount', value: 500, maxDiscount: null }, 320)).toBe(320);
  });

  it('[21.15][AC-1] the coupon applies first and points cover at most what is left', () => {
    expect(computeQuote({ lines: [{ unitPrice: 1280, qty: 1 }], pointsBalance: 120, usePoints: true, discount: 100 })).toMatchObject({
      subtotal: 1280,
      discount: 100,
      pointsUsed: 120,
      total: 1060,
    });
    expect(computeQuote({ lines: [{ unitPrice: 300, qty: 1 }], pointsBalance: 500, usePoints: true, discount: 280 }).pointsUsed).toBe(20);
  });

  it('[21.2][AC-2] gives the reason a coupon cannot be used', () => {
    expect(couponBlock(wallet({}), [soup], now)).toBeNull();
    expect(couponBlock(wallet({}, 'used'), [soup], now)).toBe('used');
    expect(couponBlock(wallet({ endsAt: '2026-12-19T00:00:00.000Z' }), [soup], now)).toBe('expired');
    expect(couponBlock(wallet({ minSubtotal: 5000 }), [soup], now)).toBe('min_subtotal');
    expect(couponBlock(wallet({ minSubtotal: 0, category: '主菜' }), [soup], now)).toBe('no_eligible_items');
  });
});

describe('demo data driver mirrors the coupon functions', () => {
  it('[21.15][AC-1] uses the coupon with the order and recomputes the total', async () => {
    const res = await memoryRepo.placeOrder(order({ usePoints: true, memberCouponId: await codeOf('WELCOME100') }));
    expect(res.ok && [res.order.subtotal, res.order.discount, res.order.pointsUsed, res.order.total]).toEqual([1280, 100, 120, 1060]);
    expect((await memoryRepo.listMemberCoupons(shopper.id)).find((c) => c.coupon.code === 'WELCOME100')?.status).toBe('used');
  });

  it('[21.15][AC-2] refuses expired, ineligible and other members\u2019 coupons without creating an order', async () => {
    expect(await memoryRepo.placeOrder(order({ memberCouponId: await codeOf('AUTUMN50') }))).toMatchObject({ ok: false, code: 'COUPON_INVALID' });
    expect(await memoryRepo.placeOrder(order({ memberCouponId: await codeOf('MAIN90') }))).toMatchObject({ ok: false, code: 'COUPON_INVALID' });
    expect(await memoryRepo.placeOrder(order({ memberId: staff.id, memberCouponId: await codeOf('WELCOME100') }))).toMatchObject({
      ok: false,
      code: 'COUPON_INVALID',
    });
    expect(await memoryRepo.listMemberOrders(shopper.id)).toHaveLength(0);
  });

  it('[21.15][AC-3] a coupon is used once and comes back once when the order is cancelled', async () => {
    const id = await codeOf('WELCOME100');
    const first = await memoryRepo.placeOrder(order({ memberCouponId: id }));
    if (!first.ok) throw new Error(first.message);
    expect(await memoryRepo.placeOrder(order({ memberCouponId: id }))).toMatchObject({ ok: false, code: 'COUPON_INVALID' });
    await memoryRepo.cancelOrder(first.order.id, shopper.id);
    await memoryRepo.cancelOrder(first.order.id, shopper.id);
    expect((await memoryRepo.placeOrder(order({ memberCouponId: id }))).ok).toBe(true);
    expect(await memoryRepo.placeOrder(order({ memberCouponId: id }))).toMatchObject({ ok: false, code: 'COUPON_INVALID' });
  });

  it('[21.2][AC-3] members see only their own wallet; only admins hand out coupons, once each', async () => {
    expect(await memoryRepo.listMemberCoupons(staff.id)).toEqual([]);
    const input = { code: 'newyear200', title: '新春', kind: 'amount' as const, value: 200, maxDiscount: null, minSubtotal: 0, category: null, endsAt: '2099-01-01T00:00:00.000Z', phone: null };
    await expect(memoryRepo.issueCoupon({ ...input, staffId: staff.id })).rejects.toThrow('forbidden');
    expect(await memoryRepo.issueCoupon({ ...input, staffId: admin.id })).toMatchObject({ ok: true, issued: 1 });
    expect(await memoryRepo.issueCoupon({ ...input, staffId: admin.id })).toMatchObject({ ok: true, issued: 0 });
  });

  it('[21.2][AC-1] refuses a code already used by a coupon with other terms, and hands nothing out', async () => {
    const terms = { code: 'SPRING', title: '春季回饋', kind: 'amount' as const, value: 100, maxDiscount: null, minSubtotal: 500, category: null, endsAt: '2099-01-31T15:59:59.000Z', phone: null, staffId: admin.id };
    expect(await memoryRepo.issueCoupon({ ...terms, phone: '0900000000' })).toMatchObject({ ok: true, issued: 0 }); // nobody has this number
    const before = await memoryRepo.listCoupons();

    const others = [{ title: '夏季回饋' }, { kind: 'percent' as const, value: 10 }, { value: 200 }, { maxDiscount: 50 }, { minSubtotal: 0 }, { category: '主菜' }, { endsAt: '2099-02-28T15:59:59.000Z' }];
    for (const other of others) {
      expect(await memoryRepo.issueCoupon({ ...terms, ...other, code: 'spring' })).toEqual({
        ok: false,
        message: '代碼 SPRING 已經用在另一張券「春季回饋」，內容和這次填的不同。請換一個代碼；要補發原本的券，請填相同的內容。',
      });
    }
    expect(await memoryRepo.listCoupons()).toEqual(before);

    // An expired coupon's code cannot come back with new terms either.
    expect(await memoryRepo.issueCoupon({ ...terms, code: 'AUTUMN50' })).toMatchObject({ ok: false });
    // The same terms hand out the same coupon to whoever does not have it yet; another time on the same Taipei day is the same end date.
    expect(await memoryRepo.issueCoupon({ ...terms, code: 'spring', endsAt: '2099-01-30T16:00:00.000Z' })).toMatchObject({ ok: true, issued: 1 });
  });
});
