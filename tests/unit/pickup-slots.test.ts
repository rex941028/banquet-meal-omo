import { beforeEach, describe, expect, it } from 'vitest';
import { memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { DEMO_MEMBERS, STORE_ID } from '@/lib/data/seed';
import { formatSlot, SLOT_CAPACITY, slotDayEnd, slotsForReschedule, slotState, slotTimes } from '@/lib/orders/pickup-slots';
import type { CreateOrderInput } from '@/types/contracts';
import type { PickupSlot } from '@/types/domain';

const shopper = DEMO_MEMBERS[0]!;
const staff = DEMO_MEMBERS[1]!;
const order = (slotId: string, over: Partial<CreateOrderInput> = {}): CreateOrderInput => ({
  memberId: shopper.id,
  lines: [{ slug: 'ec-sp-004', qty: 1 }],
  usePoints: false,
  slotId,
  ...over,
});
const slot = (over: Partial<PickupSlot> = {}): PickupSlot => ({
  id: 'x',
  locationId: STORE_ID,
  startsAt: '2026-12-24T03:00:00.000Z',
  endsAt: '2026-12-24T06:00:00.000Z',
  capacity: 20,
  booked: 0,
  ...over,
});

beforeEach(() => resetMemoryStore());

describe('pickup slot rules (31.7)', () => {
  it('[31.7][AC-1] three slots a day at 11, 14 and 17 Taipei time, only in the future', () => {
    const now = new Date('2026-12-20T05:00:00.000Z'); // 13:00 Taipei
    const times = slotTimes(now);
    expect(times[0]).toEqual({ startsAt: '2026-12-20T06:00:00.000Z', endsAt: '2026-12-20T09:00:00.000Z' });
    expect(times).toHaveLength(2 + 14 * 3);
    expect(formatSlot(times[0]!)).toBe('12/20（日）14:00–17:00');
  });

  it('[31.7][AC-2] a full or started slot cannot be chosen', () => {
    const now = new Date('2026-12-23T00:00:00.000Z');
    expect(slotState(slot(), now)).toBe('open');
    expect(slotState(slot({ booked: 20 }), now)).toBe('full');
    expect(slotState(slot(), new Date('2026-12-24T04:00:00.000Z'))).toBe('closed');
  });

  it('[31.7][AC-3] only slots with room that end before the deadline are offered for a move', () => {
    const now = new Date('2026-12-23T00:00:00.000Z');
    const later = slot({ id: 'late', startsAt: '2026-12-30T03:00:00.000Z', endsAt: '2026-12-30T06:00:00.000Z' });
    const full = slot({ id: 'full', booked: 20 });
    expect(slotsForReschedule([slot(), later, full], '2026-12-27T16:00:00.000Z', now).map((s) => s.id)).toEqual(['x']);
    expect(slotDayEnd('2026-12-24T12:00:00.000Z').toISOString()).toBe('2026-12-24T16:00:00.000Z');
  });
});

describe('demo data driver mirrors the pickup slot functions', () => {
  it('[31.7][AC-1] booking a slot saves it with the order and counts it', async () => {
    const [first] = await memoryRepo.listPickupSlots(STORE_ID);
    const res = await memoryRepo.placeOrder(order(first!.id));
    expect(res.ok && res.order.pickupSlot?.id).toBe(first!.id);
    expect((await memoryRepo.listPickupSlots(STORE_ID))[0]!.booked).toBe(1);
  });

  it('[31.7][AC-2] a full slot is refused and no stock is held', async () => {
    const [first] = await memoryRepo.listPickupSlots(STORE_ID);
    for (let i = 0; i < SLOT_CAPACITY; i += 1) {
      const lines = [{ slug: i % 2 ? 'ec-sp-004' : 'ec-sp-003', qty: 1 }];
      expect((await memoryRepo.placeOrder(order(first!.id, { lines }))).ok).toBe(true);
    }
    const before = (await memoryRepo.getProduct('ec-sp-002'))!.available;
    expect(await memoryRepo.placeOrder(order(first!.id, { lines: [{ slug: 'ec-sp-002', qty: 1 }] }))).toMatchObject({ ok: false, code: 'SLOT_FULL' });
    expect((await memoryRepo.getProduct('ec-sp-002'))!.available).toBe(before);
    expect(await memoryRepo.placeOrder(order('00000000-0000-4000-8000-000000000000'))).toMatchObject({ ok: false, code: 'SLOT_INVALID' });
  });

  it('[31.7][AC-3] moving is atomic, needs room, and cancelling gives the place back once', async () => {
    const [a, b] = await memoryRepo.listPickupSlots(STORE_ID);
    const placed = await memoryRepo.placeOrder(order(a!.id));
    if (!placed.ok) throw new Error(placed.message);
    expect(await memoryRepo.reschedulePickup(placed.order.id, staff.id, b!.id)).toEqual({ ok: false, reason: 'NOT_FOUND' });
    expect(await memoryRepo.reschedulePickup(placed.order.id, shopper.id, b!.id)).toEqual({ ok: true, alreadyThere: false });
    let slots = await memoryRepo.listPickupSlots(STORE_ID);
    expect([slots[0]!.booked, slots[1]!.booked]).toEqual([0, 1]);
    await memoryRepo.cancelOrder(placed.order.id, shopper.id);
    await memoryRepo.cancelOrder(placed.order.id, shopper.id);
    slots = await memoryRepo.listPickupSlots(STORE_ID);
    expect(slots[1]!.booked).toBe(0);
    expect(await memoryRepo.reschedulePickup(placed.order.id, shopper.id, a!.id)).toEqual({ ok: false, reason: 'NOT_CHANGEABLE' });
  });

  it('[31.7][AC-1] a slot past the 5-day rule moves the pickup deadline to the end of that day', async () => {
    const slots = await memoryRepo.listPickupSlots(STORE_ID);
    const last = slots[slots.length - 1]!;
    const placed = await memoryRepo.placeOrder(order(last.id));
    if (!placed.ok) throw new Error(placed.message);
    const paid = await memoryRepo.confirmPayment({ orderId: placed.order.id, amount: placed.order.total, staffId: staff.id });
    expect(paid.ok && paid.order.pickupDueAt).toBe(slotDayEnd(last.endsAt).toISOString());
  });
});
