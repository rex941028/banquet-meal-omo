import type { AdminOrderRow } from '@/lib/data/repo';
import type { Channel, OrderStatus } from '@/types/domain';

export interface OrderFilter {
  status?: OrderStatus | '';
  channel?: Channel | '';
  q?: string;
}

/** Filters admin order rows by status, sales channel, and order number / customer keyword. */
export function filterAdminOrders(rows: readonly AdminOrderRow[], filter: OrderFilter): AdminOrderRow[] {
  const keyword = (filter.q ?? '').trim().toLowerCase();
  return rows.filter((row) => {
    if (filter.status && row.order.status !== filter.status) return false;
    if (filter.channel && row.order.channel !== filter.channel) return false;
    if (keyword) {
      const hayNumber = row.order.number.toLowerCase();
      const hayCustomer = row.customerName.toLowerCase();
      if (!hayNumber.includes(keyword) && !hayCustomer.includes(keyword)) return false;
    }
    return true;
  });
}
