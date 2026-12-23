import { beforeEach, describe, expect, it } from 'vitest';
import { demoUpsertMember, memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { DEMO_MEMBERS, STORE_ID } from '@/lib/data/seed';
import { AUDIT_REVIEW_OVER, auditTargetHref, filterAudit, groupAuditByDay, needsSecondReview, parseAuditFilter } from '@/lib/audit/rules';
import type { AuditEntry } from '@/types/domain';

const staff = DEMO_MEMBERS[1]!;
const admin = DEMO_MEMBERS[2]!;
const DISH = 'ec-sp-005'; // NT$780

async function pickedUp(phone: string, qty: number) {
  const m = demoUpsertMember(phone);
  const placed = await memoryRepo.placeOrder({ memberId: m.id, lines: [{ slug: DISH, qty }], usePoints: false });
  if (!placed.ok) throw new Error(placed.message);
  const paid = await memoryRepo.confirmPayment({ orderId: placed.order.id, amount: placed.order.total, staffId: staff.id });
  if (!paid.ok) throw new Error(paid.reason);
  await memoryRepo.redeemPickup(paid.order.pickupToken!, STORE_ID, staff.id);
  return paid.order;
}
async function refundAll(order: { id: string }, qty: number, key: string) {
  const res = await memoryRepo.registerReturn({ orderId: order.id, lines: [{ slug: DISH, qty, condition: 'frozen', disposition: 'quarantine' }], reason: '顧客退貨', requestKey: key, staffId: staff.id });
  expect(res).toMatchObject({ ok: true });
  const refund = (await memoryRepo.listRefunds({ orderId: order.id }))[0]!;
  expect(await memoryRepo.markRefundPaid(refund.id, admin.id)).toMatchObject({ ok: true });
  return refund;
}
const entry = (over: Partial<AuditEntry>): AuditEntry => ({
  id: 'x', createdAt: '2026-12-22T01:00:00Z', actorId: staff.id, actorName: '王姐', action: 'payment_confirmed', targetType: 'order', targetId: 'o', targetLabel: 'T-1',
  amount: 100, before: null, after: null, needsReview: false, reviewedByName: null, reviewedAt: null, ...over,
});

beforeEach(() => resetMemoryStore());

describe('[US-14.1] back-office audit log', () => {
  it('[US-14.1][AC-1] confirming, handing over, refunding, repricing and adjusting stock each write who, what, which and how much', async () => {
    const order = await pickedUp('0955400001', 1);
    await refundAll(order, 1, 'audit-return-1');
    const product = (await memoryRepo.getProduct(DISH))!;
    await memoryRepo.updateProduct(DISH, { ...product, price: 800 } as never, admin.id);
    const lot = (await memoryRepo.listLots()).find((l) => l.productId === product.id)!;
    expect(await memoryRepo.adjustStock(lot.id, -1, '盤點少 1', admin.id)).toMatchObject({ ok: true });

    const log = await memoryRepo.listAuditLog();
    const by = (a: AuditEntry['action']) => log.filter((e) => e.action === a);
    expect(by('payment_confirmed')[0]).toMatchObject({ actorName: '王姐', targetLabel: order.number, amount: order.total });
    expect(by('pickup_redeemed')[0]).toMatchObject({ actorName: '王姐', targetType: 'order', targetLabel: order.number });
    expect(by('refund_paid')[0]).toMatchObject({ actorName: '林經理', targetType: 'refund', targetLabel: order.number, needsReview: false });
    expect(by('price_changed')[0]).toMatchObject({ targetLabel: DISH, before: '780', after: '800' });
    expect(by('stock_adjusted')[0]).toMatchObject({ targetLabel: lot.lotNo, before: String(lot.qty), after: `${lot.qty - 1}（盤點少 1）` });
    // Newest first; a save without a price change writes nothing.
    expect(log.map((e) => e.createdAt)).toEqual([...log.map((e) => e.createdAt)].sort().reverse());
    await memoryRepo.updateProduct(DISH, { ...product, price: 800 } as never, admin.id);
    expect((await memoryRepo.listAuditLog()).length).toBe(log.length);
    expect(auditTargetHref({ targetType: 'order', targetLabel: 'T-1' })).toBe('/admin/orders?q=T-1');
    expect(auditTargetHref({ targetType: 'product', targetLabel: DISH })).toBe(`/admin/products/${DISH}`);
  });

  it('[US-14.1][AC-1] the page groups by Taipei date, newest first, and filters by action, staff and date', () => {
    const list = [
      entry({ id: 'a', createdAt: '2026-12-21T15:59:00Z' }), // 12/21 23:59 Taipei
      entry({ id: 'b', createdAt: '2026-12-21T16:01:00Z', action: 'refund_paid', actorId: admin.id }), // 12/22 00:01
      entry({ id: 'c', createdAt: '2026-12-22T03:00:00Z' }),
    ];
    expect(groupAuditByDay(list).map((g) => [g.day, g.entries.map((e) => e.id)])).toEqual([
      ['2026-12-22', ['c', 'b']],
      ['2026-12-21', ['a']],
    ]);
    const f = parseAuditFilter({ action: 'refund_paid', actor: admin.id, from: '2026-12-22', to: '2026-12-22' });
    expect(filterAudit(list, f).map((e) => e.id)).toEqual(['b']);
    expect(parseAuditFilter({ action: 'drop table', actor: 'x', from: '22/12' })).toEqual({ action: '', actorId: '', from: '', to: '' });
  });

  it('[US-14.1][AC-4] a filter that matches nothing gives an empty list', () => {
    expect(filterAudit([entry({})], parseAuditFilter({ action: 'role_changed' }))).toEqual([]);
    expect(filterAudit([entry({})], parseAuditFilter({ from: '2027-01-01' }))).toEqual([]);
  });

  it('[US-14.1][AC-5] a refund over NT$2,000 needs a second administrator; the one who paid it cannot sign it off', async () => {
    expect(needsSecondReview('refund_paid', AUDIT_REVIEW_OVER)).toBe(false);
    expect(needsSecondReview('refund_paid', AUDIT_REVIEW_OVER + 1)).toBe(true);
    expect(needsSecondReview('payment_confirmed', 99999)).toBe(false);

    const order = await pickedUp('0955400002', 3);
    const refund = await refundAll(order, 3, 'audit-return-2');
    expect(refund.amount).toBeGreaterThan(AUDIT_REVIEW_OVER);
    const big = (await memoryRepo.listAuditLog()).find((e) => e.action === 'refund_paid')!;
    expect(big).toMatchObject({ needsReview: true, reviewedAt: null });

    expect(await memoryRepo.reviewAuditEntry(big.id, admin.id)).toMatchObject({ ok: false, message: expect.stringContaining('另一位管理者') });
    const second = demoUpsertMember('0955400099');
    await expect(memoryRepo.reviewAuditEntry(big.id, second.id)).rejects.toThrow('forbidden');
    // A second administrator (the staff screen arrives with US-14.4); the demo store is reached directly.
    const store = (globalThis as unknown as { __bmoStore: { members: { id: string; role: string }[] } }).__bmoStore;
    store.members.find((m) => m.id === second.id)!.role = 'admin';
    expect(await memoryRepo.reviewAuditEntry(big.id, second.id)).toEqual({ ok: true, already: false });
    expect(await memoryRepo.reviewAuditEntry(big.id, second.id)).toEqual({ ok: true, already: true });
    expect((await memoryRepo.listAuditLog()).find((e) => e.id === big.id)).toMatchObject({ needsReview: true, reviewedByName: expect.any(String), reviewedAt: expect.any(String) });
    const small = (await memoryRepo.listAuditLog()).find((e) => e.action === 'payment_confirmed')!;
    expect(await memoryRepo.reviewAuditEntry(small.id, second.id)).toMatchObject({ ok: false, message: '這筆紀錄不需要覆核' });
  });

  it('[US-14.1][AC-2] entries handed out are copies: changing one does not change the log', async () => {
    await pickedUp('0955400003', 1);
    const first = await memoryRepo.listAuditLog();
    first[0]!.amount = 1;
    first.length = 0;
    const again = await memoryRepo.listAuditLog();
    expect(again.length).toBeGreaterThan(0);
    expect(again[0]!.amount).not.toBe(1);
  });
});
