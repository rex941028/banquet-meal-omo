import { beforeEach, describe, expect, it } from 'vitest';
import { conditionsFor, dispositionAllowed, returnPointShare } from '@/lib/returns/rules';
import { memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { DEMO_MEMBERS, STORE_ID } from '@/lib/data/seed';
import type { ReturnLineInput } from '@/types/contracts';

const shopper = DEMO_MEMBERS[0]!;
const staff = DEMO_MEMBERS[1]!;

describe('return handling by storage type (#36)', () => {
  it('[31.4][AC-1] unopened gift boxes and intact small items may go back to stock', () => {
    expect(dispositionAllowed('ambient', 'unopened', 'restock')).toBe(true);
    expect(dispositionAllowed('goods', 'intact', 'restock')).toBe(true);
    expect(dispositionAllowed('frozen', 'frozen', 'quarantine')).toBe(true);
  });

  it('[31.4][AC-2] frozen, opened or damaged items can never be restocked', () => {
    expect(dispositionAllowed('frozen', 'frozen', 'restock')).toBe(false);
    expect(dispositionAllowed('ambient', 'opened', 'restock')).toBe(false);
    expect(dispositionAllowed('goods', 'damaged', 'restock')).toBe(false);
    expect(dispositionAllowed('ambient', 'intact', 'restock')).toBe(false);
    expect(conditionsFor('frozen')).toEqual(['frozen']);
  });

  it('[31.4][AC-1] points follow the returned share and a full return settles exactly', () => {
    const base = { pointsUsed: 120, pointsEarned: 46, subtotal: 4800, refundedBefore: 0, clawedBackBefore: 0 };
    const first = returnPointShare({ ...base, returnedValueBefore: 0, returnedValueNow: 2840 });
    expect(first).toEqual({ refund: 71, clawBack: 27 });
    const rest = returnPointShare({ ...base, returnedValueBefore: 2840, returnedValueNow: 1960, refundedBefore: 71, clawedBackBefore: 27 });
    expect(first.refund + rest.refund).toBe(120);
    expect(first.clawBack + rest.clawBack).toBe(46);
  });
});

describe('demo data driver: register_return', () => {
  beforeEach(() => resetMemoryStore());

  async function pickedUpOrder(lines: { slug: string; qty: number }[]) {
    const placed = await memoryRepo.placeOrder({ memberId: shopper.id, lines, usePoints: true });
    if (!placed.ok) throw new Error(placed.message);
    const paid = await memoryRepo.confirmPayment({ orderId: placed.order.id, amount: placed.order.total, staffId: staff.id });
    if (!paid.ok) throw new Error('confirm failed');
    await memoryRepo.redeemPickup(paid.order.pickupToken!, STORE_ID, staff.id);
    return placed.order;
  }
  const submit = (orderId: string, lines: ReturnLineInput[], requestKey: string, reason = '顧客退貨') =>
    memoryRepo.registerReturn({ orderId, lines, reason, requestKey, staffId: staff.id });

  it('[31.4][AC-2] a frozen item is refused for restock and goes to the disposal pool instead', async () => {
    const o = await pickedUpOrder([{ slug: 'ec-sp-003', qty: 2 }]);
    const lot = async () => (await memoryRepo.listLots()).find((l) => l.id === 'lot-ec-sp-003-s')?.qty;
    expect(await lot()).toBe(28);
    expect(await submit(o.id, [{ slug: 'ec-sp-003', qty: 1, condition: 'frozen', disposition: 'restock' }], 'key-frozen-01')).toMatchObject({
      ok: false,
      code: 'DISPOSITION_NOT_ALLOWED',
    });
    expect(await submit(o.id, [{ slug: 'ec-sp-003', qty: 1, condition: 'frozen', disposition: 'quarantine' }], 'key-frozen-02')).toMatchObject({
      ok: true,
      alreadyProcessed: false,
    });
    expect(await lot()).toBe(28);
    const found = await memoryRepo.findOrderForReturn(o.number);
    expect(found?.returns[0]).toMatchObject({ reason: '顧客退貨', handledBy: staff.displayName });
    expect(found?.lines[0]).toMatchObject({ bought: 2, returned: 1 });
  });

  it('[31.4][AC-3] the same submission twice is processed once, and a full return closes the order', async () => {
    const o = await pickedUpOrder([{ slug: 'ec-sp-003', qty: 1 }]);
    const line: ReturnLineInput = { slug: 'ec-sp-003', qty: 1, condition: 'frozen', disposition: 'quarantine' };
    const pointsBefore = (await memoryRepo.getMember(shopper.id))?.points;
    const a = await submit(o.id, [line], 'key-repeat-01');
    const b = await submit(o.id, [line], 'key-repeat-01');
    expect(a.ok && b.ok && b.alreadyProcessed && a.returnId === b.returnId).toBe(true);
    expect((await memoryRepo.findOrderForReturn(o.number))?.returns).toHaveLength(1);
    expect((await memoryRepo.getOrder(o.id))?.status).toBe('returned');
    expect(await submit(o.id, [line], 'key-repeat-02')).toMatchObject({ ok: false, code: 'NOT_RETURNABLE' });
    // 1,280 subtotal: 120 points used come back, 11 earned are taken back.
    expect((await memoryRepo.getMember(shopper.id))?.points).toBe((pointsBefore ?? 0) + 120 - 11);
  });

  it('[31.4][AC-2] cannot return more than was bought, or without a reason', async () => {
    const o = await pickedUpOrder([{ slug: 'ec-sp-002', qty: 1 }]);
    const line: ReturnLineInput = { slug: 'ec-sp-002', qty: 2, condition: 'frozen', disposition: 'quarantine' };
    expect(await submit(o.id, [line], 'key-qty-0001')).toMatchObject({ ok: false, code: 'QTY_EXCEEDED' });
    expect(await submit(o.id, [{ ...line, qty: 1 }], 'key-qty-0002', ' ')).toMatchObject({ ok: false, code: 'REASON_REQUIRED' });
  });
});
