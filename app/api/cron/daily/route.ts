import { NextResponse } from 'next/server';
import { getRepo } from '@/lib/data';

/**
 * Daily housekeeping, called by Vercel Cron at 09:00 Taipei (01:00 UTC).
 * - #8 / US-04.3: expire point credits whose 12 months have passed.
 * Every step is idempotent, so a retried or repeated run changes nothing more.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const repo = getRepo();
  const pointsExpired = await repo.expirePoints();
  return NextResponse.json({ pointsExpired });
}
