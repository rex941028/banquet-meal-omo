import { beforeEach, describe, expect, it } from 'vitest';
import { memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { DEMO_MEMBERS } from '@/lib/data/seed';
import { checkGiftDate, checkGiftQty, giftOrderable, taipeiDate } from '@/lib/gifts/rules';
import type { GiftRequestInput } from '@/types/contracts';
import { DEMO_FOOD_BUSINESS } from '@/lib/data/legal-label-seed';

const customer = DEMO_MEMBERS[0]!;
const staff = DEMO_MEMBERS[1]!;
const now = new Date();
const input = (over: Partial<GiftRequestInput> = {}): GiftRequestInput => ({
  requestKey: 'key-0000-0001',
  productSlug: 'ec-bakery-001',
  qty: '30',
  wantedOn: taipeiDate(now, 10),
  contactName: '林小姐',
  contactPhone: '0912000111',
  note: '',
  memberId: null,
  ...over,
});

beforeEach(() => resetMemoryStore());

describe('gift box rules (US-07)', () => {
  it('[US-07.2][AC-2] the quantity is a whole number from the minimum up', () => {
    expect(checkGiftQty('20', 20, 66)).toBeNull();
    expect(checkGiftQty('19', 20, 66)?.code).toBe('QTY_TOO_LOW');
    expect(checkGiftQty('20.5', 20, 66)?.code).toBe('QTY_TOO_LOW');
    expect(checkGiftQty('abc', 20, 66)?.code).toBe('QTY_TOO_LOW');
  });

  it('[US-07.2][AC-3] more than the venue can supply names the limit', () => {
    expect(checkGiftQty('70', 20, 66)).toEqual({ code: 'QTY_TOO_HIGH', message: '目前最多能供應 66 盒，需要更多請直接聯絡會館', supply: 66 });
  });

  it('[US-07.3][AC-2] the date respects the lead time and the 120-day window', () => {
    const at = new Date('2026-12-20T00:00:00.000Z');
    expect(checkGiftDate('2026-12-27', 7, at)).toBeNull();
    expect(checkGiftDate('2026-12-26', 7, at)?.code).toBe('DATE_INVALID');
    expect(checkGiftDate('2027-06-01', 7, at)?.code).toBe('DATE_INVALID');
  });

  it('[US-07.1][AC-2] an incomplete label means no ordering', () => {
    const box = { isActive: true, status: 'ready' as const, ingredients: ['麵粉'], allergens: ['蛋'], netWeightG: null, storage: '常溫', shelfLifeDays: 21, ...DEMO_FOOD_BUSINESS, dietType: 'lacto_ovo' as const, additives: ['無'] };
    expect(giftOrderable(box)?.code).toBe('LABEL_INCOMPLETE');
    expect(giftOrderable({ ...box, netWeightG: 440 })).toBeNull();
  });
});

describe('demo data driver mirrors submit_gift_request', () => {
  it('[US-07.1][AC-1] gift boxes show price, minimum quantity and supply', async () => {
    const boxes = await memoryRepo.listGiftBoxes();
    expect(boxes.map((b) => b.product.slug).sort()).toEqual(['ec-bakery-001', 'ec-bakery-002', 'ec-bakery-003']);
    expect(await memoryRepo.getGiftBox('ec-bakery-001')).toMatchObject({ minOrderQty: 20, leadDays: 7, supply: 66 });
    expect(await memoryRepo.getGiftBox('dong-po-rou')).toBeNull();
  });

  it('[US-07.3][AC-1] a request gets a number, an integer subtotal and waits for the venue', async () => {
    const res = await memoryRepo.submitGiftRequest(input({ memberId: customer.id }));
    expect(res).toMatchObject({ ok: true, already: false, qty: 30, subtotal: 30 * 580 });
    const [saved] = await memoryRepo.listGiftRequests();
    expect(saved).toMatchObject({ status: 'pending', productName: expect.stringContaining('柚香流心酥') });
  });

  it('[US-07.3][AC-3] resubmitting returns the same request; missing contact is refused', async () => {
    const first = await memoryRepo.submitGiftRequest(input());
    const again = await memoryRepo.submitGiftRequest(input());
    expect(again).toMatchObject({ ok: true, already: true, number: first.ok ? first.number : '' });
    expect(await memoryRepo.submitGiftRequest(input({ requestKey: 'key-0000-0002', contactPhone: '123' }))).toMatchObject({ ok: false, code: 'CONTACT_REQUIRED' });
    expect(await memoryRepo.listGiftRequests()).toHaveLength(1);
  });

  it('[US-07.3][AC-1] staff confirm a pending request once', async () => {
    const res = await memoryRepo.submitGiftRequest(input());
    if (!res.ok) throw new Error(res.message);
    await expect(memoryRepo.setGiftRequestStatus(res.number, 'confirmed', customer.id)).rejects.toThrow('forbidden');
    expect(await memoryRepo.setGiftRequestStatus(res.number, 'confirmed', staff.id)).toEqual({ ok: true });
    expect(await memoryRepo.setGiftRequestStatus(res.number, 'declined', staff.id)).toEqual({ ok: false, reason: 'NOT_PENDING' });
  });
});
