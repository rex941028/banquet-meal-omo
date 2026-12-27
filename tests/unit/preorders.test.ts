import { beforeEach, describe, expect, it } from 'vitest';
import { memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { DEMO_MEMBERS } from '@/lib/data/seed';
import { campaignState, closesIn, pickupDates, preorderPrice, validPickupDate } from '@/lib/preorders/rules';
import type { PaymentConfirmation } from '@/types/contracts';

const customer = DEMO_MEMBERS[0]!;
const staff = DEMO_MEMBERS[1]!;
const admin = DEMO_MEMBERS[2]!;
const OPEN = '55555555-0000-4000-8000-000000000001';
const CLOSED = '55555555-0000-4000-8000-000000000002';
const campaign = { isActive: true, opensAt: '2026-12-01T00:00:00Z', closesAt: '2027-01-10T15:59:59Z', earlyUntil: '2026-12-20T15:59:59Z', pickupFrom: '2027-01-25', pickupTo: '2027-01-28' };

beforeEach(() => resetMemoryStore());

async function pickupOn(): Promise<string> {
  const c = (await memoryRepo.getPreorderCampaign(OPEN))!;
  return pickupDates(c, new Date())[1]!;
}

describe('preorder rules (US-12.1)', () => {
  it('[補充][US-12.1][AC-1] early price until early_until, then the normal price', () => {
    const item = { price: 1180, earlyPrice: 1080 };
    expect(preorderPrice(item, campaign, new Date('2026-12-20T15:00:00Z'))).toBe(1080);
    expect(preorderPrice(item, campaign, new Date('2026-12-20T16:00:00Z'))).toBe(1180);
    expect(preorderPrice({ price: 1180, earlyPrice: null }, campaign, new Date('2026-12-10T00:00:00Z'))).toBe(1180);
  });

  it('[補充][US-12.1][AC-1] the early price never costs more than the normal price', () => {
    expect(preorderPrice({ price: 680, earlyPrice: 1200 }, campaign, new Date('2026-12-10T00:00:00Z'))).toBe(680);
  });

  it('[補充][US-12.1][AC-2] a campaign is open only between its open and close time', () => {
    expect(campaignState(campaign, new Date('2026-11-30T00:00:00Z'))).toBe('upcoming');
    expect(campaignState(campaign, new Date('2027-01-10T15:59:58Z'))).toBe('open');
    expect(campaignState(campaign, new Date('2027-01-10T16:00:00Z'))).toBe('closed');
    expect(campaignState({ ...campaign, isActive: false }, new Date('2026-12-15T00:00:00Z'))).toBe('upcoming');
    expect(closesIn(campaign.closesAt, new Date('2027-01-08T12:00:00Z'))).toBe('還有 2 天 3 小時截止');
    expect(closesIn(campaign.closesAt, new Date('2027-01-11T00:00:00Z'))).toBe('已截止');
  });

  it('[補充][US-12.1][AC-3] only dates in the campaign range and after today can be picked', () => {
    expect(pickupDates(campaign, new Date('2026-12-15T00:00:00Z'))).toEqual(['2027-01-25', '2027-01-26', '2027-01-27', '2027-01-28']);
    // On 01/26 (Taipei) only the later dates are left.
    expect(pickupDates(campaign, new Date('2027-01-26T01:00:00Z'))).toEqual(['2027-01-27', '2027-01-28']);
    expect(validPickupDate(campaign, '2027-01-29', new Date('2026-12-15T00:00:00Z'))).toBe(false);
    expect(validPickupDate(campaign, 'tomorrow', new Date('2026-12-15T00:00:00Z'))).toBe(false);
  });
});

describe('demo data driver mirrors place_preorder', () => {
  it('[補充][US-12.1][AC-1] records the campaign and pickup date at the early price, without holding stock', async () => {
    const stock = (await memoryRepo.getProduct('ec-hotpot-001'))!.available;
    const day = await pickupOn();
    const res = await memoryRepo.placePreorder({ memberId: customer.id, campaignId: OPEN, lines: [{ slug: 'ec-hotpot-001', qty: 2 }], pickupOn: day });
    expect(res.ok && res.order).toMatchObject({ subtotal: 2160, total: 2160, preorder: { campaignId: OPEN, pickupOn: day } });
    expect((await memoryRepo.getProduct('ec-hotpot-001'))!.available).toBe(stock);
    expect((await memoryRepo.getPreorderCampaign(OPEN))!.items.find((i) => i.slug === 'ec-hotpot-001')!.sold).toBe(2);
    expect((await memoryRepo.getProduct('ec-hotpot-001'))!.preorder).toMatchObject({ campaignId: OPEN, remaining: 48 });
  });

  it('[補充][US-12.1][AC-1] the pickup deadline counts from the pickup date', async () => {
    const day = await pickupOn();
    const res = await memoryRepo.placePreorder({ memberId: customer.id, campaignId: OPEN, lines: [{ slug: 'ec-hotpot-002', qty: 1 }], pickupOn: day });
    if (!res.ok) throw new Error(res.message);
    const c: PaymentConfirmation = { orderId: res.order.id, amount: res.order.total, staffId: staff.id };
    const paid = await memoryRepo.confirmPayment(c);
    expect(paid.ok).toBe(true);
    const due = new Date((await memoryRepo.getOrder(res.order.id))!.pickupDueAt!);
    // Midnight (Taipei) starting the 6th day counted from the pickup date.
    expect(due.toISOString()).toBe(new Date(Date.parse(`${day}T00:00:00+08:00`) + 6 * 86_400_000).toISOString());
  });

  it('[補充][US-12.1][AC-2] a full item and a closed campaign are refused; cancelling gives the quota back', async () => {
    const day = await pickupOn();
    const first = await memoryRepo.placePreorder({ memberId: customer.id, campaignId: OPEN, lines: [{ slug: 'ec-bakery-002', qty: 2 }], pickupOn: day });
    expect(first.ok).toBe(true);
    expect(await memoryRepo.placePreorder({ memberId: customer.id, campaignId: OPEN, lines: [{ slug: 'ec-bakery-002', qty: 1 }], pickupOn: day })).toMatchObject({
      ok: false,
      code: 'PREORDER_FULL',
      remaining: 0,
    });
    expect(await memoryRepo.placePreorder({ memberId: customer.id, campaignId: CLOSED, lines: [{ slug: 'ec-bakery-001', qty: 1 }], pickupOn: day })).toMatchObject({
      ok: false,
      code: 'PREORDER_CLOSED',
    });
    if (first.ok) await memoryRepo.cancelOrder(first.order.id, customer.id);
    expect((await memoryRepo.getPreorderCampaign(OPEN))!.items.find((i) => i.slug === 'ec-bakery-002')!.sold).toBe(0);
  });

  it('[補充][US-12.1][AC-3] a date outside the range or a product outside the campaign is refused', async () => {
    expect(await memoryRepo.placePreorder({ memberId: customer.id, campaignId: OPEN, lines: [{ slug: 'ec-hotpot-001', qty: 1 }], pickupOn: '2099-01-01' })).toMatchObject({
      ok: false,
      code: 'PICKUP_DATE_INVALID',
    });
    expect(await memoryRepo.placePreorder({ memberId: customer.id, campaignId: OPEN, lines: [{ slug: 'ec-sp-001', qty: 1 }], pickupOn: await pickupOn() })).toMatchObject({
      ok: false,
      code: 'PRODUCT_UNAVAILABLE',
    });
  });

  it('[補充][US-12.1][AC-1] only admins create campaigns, with pickup after the close', async () => {
    const now = Date.now();
    const iso = (d: number) => new Date(now + d * 86_400_000).toISOString();
    const day = (d: number) => new Date(now + 8 * 3_600_000 + d * 86_400_000).toISOString().slice(0, 10);
    const input = { title: '端午粽預購', opensAt: iso(0), closesAt: iso(10), earlyUntil: null, pickupFrom: day(12), pickupTo: day(14), items: [{ slug: 'ec-rc-001', earlyPrice: null, quota: 100 }] };
    await expect(memoryRepo.savePreorderCampaign({ ...input, staffId: staff.id })).rejects.toThrow('forbidden');
    expect(await memoryRepo.savePreorderCampaign({ ...input, pickupFrom: day(2), pickupTo: day(3), staffId: admin.id })).toMatchObject({ ok: false });
    expect(await memoryRepo.savePreorderCampaign({ ...input, items: [], staffId: admin.id })).toEqual({ ok: false, message: '請至少加入一項預購商品' });
    expect(await memoryRepo.savePreorderCampaign({ ...input, staffId: admin.id })).toMatchObject({ ok: true });
    expect((await memoryRepo.listPreorderCampaigns()).map((c) => c.title)).toContain('端午粽預購');
  });

  it('[補充][US-12.1][AC-1] an early price must be lower than the normal price, and a later price cut wins over it', async () => {
    const now = Date.now();
    const iso = (d: number) => new Date(now + d * 86_400_000).toISOString();
    const day = (d: number) => new Date(now + 8 * 3_600_000 + d * 86_400_000).toISOString().slice(0, 10);
    const input = { title: '早鳥檢查', opensAt: iso(-1), closesAt: iso(10), earlyUntil: iso(5), pickupFrom: day(12), pickupTo: day(14), staffId: admin.id };
    const hotpot = (await memoryRepo.getProduct('ec-hotpot-002'))!;
    const items = (earlyPrice: number) => [{ slug: 'ec-rc-001', earlyPrice: null, quota: 5 }, { slug: hotpot.slug, earlyPrice, quota: 5 }];
    const refused = { ok: false, message: `早鳥價要低於原價：${hotpot.name}的原價是 NT$${hotpot.price}` };
    const before = (await memoryRepo.listPreorderCampaigns({ all: true })).length;
    expect(await memoryRepo.savePreorderCampaign({ ...input, items: items(hotpot.price) })).toEqual(refused);
    expect(await memoryRepo.savePreorderCampaign({ ...input, items: items(1200) })).toEqual(refused);
    expect(await memoryRepo.listPreorderCampaigns({ all: true })).toHaveLength(before);

    const saved = await memoryRepo.savePreorderCampaign({ ...input, items: items(hotpot.price - 1) });
    if (!saved.ok) throw new Error(saved.message);
    (globalThis as unknown as { __bmoStore: { products: { slug: string; price: number }[] } }).__bmoStore.products.find((p) => p.slug === hotpot.slug)!.price = 500;
    const res = await memoryRepo.placePreorder({ memberId: customer.id, campaignId: saved.id, lines: [{ slug: hotpot.slug, qty: 2 }], pickupOn: day(13) });
    expect(res.ok && res.order.total).toBe(1000);
  });
});
