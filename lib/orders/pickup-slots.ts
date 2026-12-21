// Pickup time slots with a quota (31.7, #18). The database is the source of
// truth (pickup_slots, ensure_pickup_slots, place_order, reschedule_pickup in
// supabase/migrations); this module mirrors it for the demo data driver and the
// checkout and order pages. Change both together.
import type { PickupSlot } from '@/types/domain';

/** Slot start hours (Asia/Taipei), each lasting SLOT_HOURS. */
export const SLOT_START_HOURS = [11, 14, 17] as const;
export const SLOT_HOURS = 3;
export const SLOT_CAPACITY = 20;
/** Slots can be booked up to this many days ahead. */
export const SLOT_DAYS_AHEAD = 14;

const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;
const TAIPEI_OFFSET_MS = 8 * HOUR_MS;

function taipeiMidnight(at: Date): number {
  const t = new Date(at.getTime() + TAIPEI_OFFSET_MS);
  return Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()) - TAIPEI_OFFSET_MS;
}

/** The slots ensure_pickup_slots would create for one store, from today to SLOT_DAYS_AHEAD days ahead. */
export function slotTimes(now: Date): { startsAt: string; endsAt: string }[] {
  const today = taipeiMidnight(now);
  const out: { startsAt: string; endsAt: string }[] = [];
  for (let d = 0; d <= SLOT_DAYS_AHEAD; d += 1) {
    for (const h of SLOT_START_HOURS) {
      const start = today + d * DAY_MS + h * HOUR_MS;
      if (start > now.getTime()) out.push({ startsAt: new Date(start).toISOString(), endsAt: new Date(start + SLOT_HOURS * HOUR_MS).toISOString() });
    }
  }
  return out;
}

export function slotBookable(startsAt: string, now: Date): boolean {
  const t = new Date(startsAt).getTime();
  return t > now.getTime() && t <= now.getTime() + SLOT_DAYS_AHEAD * DAY_MS;
}

export type SlotState = 'open' | 'full' | 'closed';

export function slotState(slot: Pick<PickupSlot, 'startsAt' | 'capacity' | 'booked'>, now: Date): SlotState {
  if (!slotBookable(slot.startsAt, now)) return 'closed';
  return slot.booked >= slot.capacity ? 'full' : 'open';
}

/** End of the slot's Taipei day: a paid order may be picked up until then even past the 5-day rule. */
export function slotDayEnd(endsAt: string): Date {
  return new Date(taipeiMidnight(new Date(new Date(endsAt).getTime() - 1)) + DAY_MS);
}

/** "12/24（四）11:00–14:00" in Taipei time. */
export function formatSlot(slot: Pick<PickupSlot, 'startsAt' | 'endsAt'>): string {
  const fmt = (iso: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', ...opts }).format(new Date(iso));
  const day = fmt(slot.startsAt, { month: 'numeric', day: 'numeric' });
  const weekday = fmt(slot.startsAt, { weekday: 'short' }).replace('週', '');
  const time = (iso: string) => fmt(iso, { hour: '2-digit', minute: '2-digit', hour12: false });
  return `${day}（${weekday}）${time(slot.startsAt)}–${time(slot.endsAt)}`;
}

/** Slots a paid order may move to: open, and ending before its pickup deadline. */
export function slotsForReschedule<T extends PickupSlot>(slots: T[], dueAt: string | null, now: Date): T[] {
  return slots.filter((s) => slotState(s, now) === 'open' && (!dueAt || new Date(s.endsAt).getTime() <= new Date(dueAt).getTime()));
}
