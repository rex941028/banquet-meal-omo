import { NextResponse, type NextRequest } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { getRepo } from '@/lib/data';
import { buildOrdersCsv } from '@/lib/orders/csv';
import { filterAdminOrders } from '@/lib/orders/filter';
import { CHANNEL_LABEL, STATUS_LABEL } from '@/lib/orders/status';
import type { Channel, OrderStatus } from '@/types/domain';

const VALID_STATUSES = new Set<string>(Object.keys(STATUS_LABEL));
const VALID_CHANNELS = new Set<string>(Object.keys(CHANNEL_LABEL));

export async function GET(req: NextRequest) {
  const member = await getSession();
  if (!member) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (member.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { searchParams } = req.nextUrl;
  const rawStatus = searchParams.get('status') ?? '';
  const rawChannel = searchParams.get('channel') ?? '';
  const status: OrderStatus | '' = VALID_STATUSES.has(rawStatus) ? (rawStatus as OrderStatus) : '';
  const channel: Channel | '' = VALID_CHANNELS.has(rawChannel) ? (rawChannel as Channel) : '';

  const rows = await getRepo().listAllOrders({ limit: 1000 });
  const filtered = filterAdminOrders(rows, {
    status,
    channel,
    q: searchParams.get('q') ?? undefined,
  });

  const csv = buildOrdersCsv(filtered);
  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="orders-${stamp}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
