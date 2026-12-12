import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { getRepo } from '@/lib/data';
import { buildInventoryCsv } from '@/lib/orders/csv';

export async function GET() {
  const member = await getSession();
  if (!member) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (member.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const lots = await getRepo().listLots();
  const csv = buildInventoryCsv(lots);
  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="inventory-${stamp}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
