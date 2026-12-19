import { beforeEach, describe, expect, it } from 'vitest';
import { isOverdue, lastPickupDay, pickupDueFrom, reminderDue } from '@/lib/orders/pickup-deadline';
import { memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { DEMO_MEMBERS, STORE_ID } from '@/lib/data/seed';

const shopper = DEMO_MEMBERS[0]!;
const staff = DEMO_MEMBERS[1]!;
const HOUR = 60 * 60_000;

describe('pickup deadline rules (#37)', () => {
  it('[31.6][AC-1] the deadline is the end of the 5th day after confirmation, Taipei time', () => {
    // 2026-12-19 23:30 in Taipei is 15:30 UTC; the last pickup day is 12-24.
    const due = pickupDueFrom(new Date('2026-12-19T15:30:00.000Z'));
    expect(due.toISOString()).toBe('2026-12-24T16:00:00.000Z');
    expect(lastPickupDay(due.toISOString()).slice(0, 10)).toBe('2026-12-24');
  });

  it('[31.6][AC-3] the reminder is due only in the last 24 hours, and overdue only after the deadline', () => {
    const due = '2026-12-22T16:00:00.000Z';
    expect(reminderDue(due, new Date('2026-12-21T15:59:00.000Z'))).toBe(false);
    expect(reminderDue(due, new Date('2026-12-22T01:00:00.000Z'))).toBe(true);
    expect(reminderDue(due, new Date('2026-12-22T16:00:00.000Z'))).toBe(false);
    expect(isOverdue(due, new Date('2026-12-22T15:59:59.000Z'))).toBe(false);
    expect(isOverdue(due, new Date('2026-12-22T16:00:00.000Z'))).toBe(true);
  });
});

describe('demo data driver: daily pickup-deadline job', () => {
  beforeEach(() => resetMemoryStore());

  async function readyOrder(slug: string) {
    const placed = await memoryRepo.placeOrder({ memberId: shopper.id, lines: [{ slug, qty: 1 }], usePoints: false });
    if (!placed.ok) throw new Error(placed.message);
    const paid = await memoryRepo.confirmPayment({ orderId: placed.order.id, amount: placed.order.total, staffId: staff.id });
    if (!paid.ok) throw new Error('confirm failed');
    return paid.order;
  }

  it('[31.6][AC-1] reminds once the day before the deadline', async () => {
    const o = await readyOrder('ec-sp-003');
    const due = new Date(o.pickupDueAt!).getTime();
    expect((await memoryRepo.processPickupDeadlines(new Date(due - 30 * HOUR))).reminded).toBe(0);
    expect((await memoryRepo.processPickupDeadlines(new Date(due - 12 * HOUR))).reminded).toBe(1);
    expect((await memoryRepo.processPickupDeadlines(new Date(due - 6 * HOUR))).reminded).toBe(0);
    expect((await memoryRepo.listNotifications(shopper.id)).filter((n) => n.kind === 'pickup_reminder')).toHaveLength(1);
  });

  it('[31.6][AC-2] an unclaimed frozen order becomes overdue, its stock is written off and its code stops working', async () => {
    const o = await readyOrder('ec-sp-003');
    const after = new Date(new Date(o.pickupDueAt!).getTime() + HOUR);
    expect(await memoryRepo.processPickupDeadlines(after)).toEqual({ reminded: 0, overdue: 1, refunds: 0 });
    expect((await memoryRepo.getOrder(o.id))?.status).toBe('overdue');
    expect((await memoryRepo.listLots()).find((l) => l.id === 'lot-ec-sp-003-s')?.qty).toBe(29);
    expect((await memoryRepo.getProduct('ec-sp-003'))?.available).toBe(29);
    expect((await memoryRepo.redeemPickup(o.pickupToken!, STORE_ID, staff.id)).status).toBe('overdue');
    expect((await memoryRepo.listNotifications(shopper.id)).some((n) => n.kind === 'pickup_overdue')).toBe(true);
  });

  it('[31.6][AC-3] a rerun or an order already picked up changes nothing', async () => {
    const picked = await readyOrder('ec-sp-002');
    await memoryRepo.redeemPickup(picked.pickupToken!, STORE_ID, staff.id);
    const later = new Date(new Date(picked.pickupDueAt!).getTime() + 48 * HOUR);
    expect(await memoryRepo.processPickupDeadlines(later)).toEqual({ reminded: 0, overdue: 0, refunds: 0 });
    expect((await memoryRepo.getOrder(picked.id))?.status).toBe('picked_up');
    expect((await memoryRepo.listLots()).find((l) => l.id === 'lot-ec-sp-002-s')?.qty).toBe(39);
  });
});
