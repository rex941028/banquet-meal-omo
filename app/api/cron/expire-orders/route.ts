import { NextResponse } from 'next/server';
import { getRepo } from '@/lib/data';
import { deliverDueNotifications } from '@/lib/notifications/deliver';

/**
 * US-3.6: cancel unpaid orders past their hold and release stock. Called by Vercel Cron every 5 minutes.
 * US-12.3 (#85): then tells members who asked that a sold-out dish is back (stock freed above counts).
 * 4.1 (#44): also sends the LINE copies of notifications that are due, including retries.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const repo = getRepo();
  const released = await repo.releaseExpired();
  const restocked = await repo.notifyRestocked();
  const line = await deliverDueNotifications(repo);
  return NextResponse.json({ released, restocked, line });
}
