// Pickup deadline (31.6, #37). The database is the source of truth
// (_pickup_due_from and process_pickup_deadlines in supabase/migrations); this
// module mirrors it for the demo data driver and the order pages.

/** Days the customer has to pick up after the transfer is confirmed (7-ELEVEN frozen pickup and Shopee use 5). */
export const PICKUP_DAYS = 5;
/** The reminder goes out in the last 24 hours before the deadline. */
export const REMINDER_HOURS = 24;

const TAIPEI_OFFSET_MS = 8 * 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

/** Midnight (Asia/Taipei) that starts the day after the last pickup day. */
export function pickupDueFrom(confirmedAt: Date): Date {
  const taipei = new Date(confirmedAt.getTime() + TAIPEI_OFFSET_MS);
  const startOfTaipeiDay = Date.UTC(taipei.getUTCFullYear(), taipei.getUTCMonth(), taipei.getUTCDate());
  return new Date(startOfTaipeiDay + (PICKUP_DAYS + 1) * DAY_MS - TAIPEI_OFFSET_MS);
}

/** The last calendar day the customer can pick up, as shown to people. */
export function lastPickupDay(dueAt: string): string {
  return new Date(new Date(dueAt).getTime() - 1000).toISOString();
}

export function reminderDue(dueAt: string, now: Date): boolean {
  const due = new Date(dueAt).getTime();
  return due > now.getTime() && due <= now.getTime() + REMINDER_HOURS * 60 * 60_000;
}

export function isOverdue(dueAt: string, now: Date): boolean {
  return new Date(dueAt).getTime() <= now.getTime();
}
