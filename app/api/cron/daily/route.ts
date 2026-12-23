import { NextResponse } from 'next/server';
import { getRepo } from '@/lib/data';
import { deliverDueNotifications } from '@/lib/notifications/deliver';

/**
 * Daily housekeeping, called by Vercel Cron at 09:00 Taipei (01:00 UTC).
 * - #8 / US-04.3: expire point credits whose 12 months have passed.
 * - US-04.3: remind once per credit that expires within 30 days.
 * - #37 / 31.6: remind the day before the pickup deadline, then handle overdue orders
 *   (ambient items and small items get a refund record).
 * - #18 / 31.7: keep 14 days of pickup slots open.
 * - #44 / 4.1: send the LINE copies of the reminders created above.
 * - 30.3: log new low-stock and lot-expiry alerts (once per item and level).
 * - 21.1: re-work out member tiers as orders leave the 12-month window.
 * - US-04.5: birthday gifts for this month's birthdays, once a year each (on the 1st for most).
 * Every step is idempotent, so a retried or repeated run changes nothing more.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const repo = getRepo();
  const pointsExpired = await repo.expirePoints();
  const pointsReminded = await repo.remindExpiringPoints();
  const pickup = await repo.processPickupDeadlines();
  const slotsAdded = await repo.ensurePickupSlots();
  const line = await deliverDueNotifications(repo);
  const stockAlerts = await repo.raiseStockAlerts();
  const tiersChanged = await repo.refreshMemberTiers();
  const birthdayGifts = await repo.grantBirthdayGifts();
  return NextResponse.json({ pointsExpired, pointsReminded, ...pickup, slotsAdded, line, stockAlerts, tiersChanged, birthdayGifts });
}
