import { NextResponse } from 'next/server';
import { getRepo } from '@/lib/data';

/**
 * Daily housekeeping, called by Vercel Cron at 09:00 Taipei (01:00 UTC).
 * - #8 / US-04.3: expire point credits whose 12 months have passed.
 * - #37 / 31.6: remind the day before the pickup deadline, then handle overdue orders.
 * Every step is idempotent, so a retried or repeated run changes nothing more.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const repo = getRepo();
  const pointsExpired = await repo.expirePoints();
  const pickup = await repo.processPickupDeadlines();
  return NextResponse.json({ pointsExpired, ...pickup });
}
