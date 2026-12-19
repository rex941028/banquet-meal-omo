import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { filterOrders, parseOrderFilters, taipeiDay } from '@/lib/orders/admin-filter';
import { ordersToCsv } from '@/lib/orders/csv';

/** CSV of the orders that match the current filters. Administrators only, same as the page. */
export async function GET(request: Request) {
  await requireRole(['admin'], '/admin/orders');
  const url = new URL(request.url);
  const filters = parseOrderFilters(Object.fromEntries(url.searchParams));
  const rows = filterOrders(await getRepo().listAllOrders(), filters);
  const name = `orders-${taipeiDay(new Date().toISOString())}.csv`;
  return new Response(ordersToCsv(rows), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${name}"`,
      'Cache-Control': 'no-store',
    },
  });
}
