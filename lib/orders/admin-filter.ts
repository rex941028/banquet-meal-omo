import type { AdminOrderRow } from '@/lib/data/repo';
import type { OrderStatus } from '@/types/domain';
import { STATUS_LABEL } from '@/lib/orders/status';

/**
 * Back-office order filters, read from the URL so a refresh or a shared link keeps them.
 * Pure: the page, the CSV export and the tests share it. Adapted from verbum-wedding orders-filter.
 */
export interface OrderFilters {
  q: string;
  status: OrderStatus | '';
  /** 'YYYY-MM-DD', Taipei calendar days, inclusive. */
  from: string;
  to: string;
}

const STATUSES = Object.keys(STATUS_LABEL) as OrderStatus[];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

type Raw = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

/** Unknown statuses and malformed dates are dropped rather than rejected. */
export function parseOrderFilters(raw: Raw): OrderFilters {
  const status = one(raw.status);
  const from = one(raw.from);
  const to = one(raw.to);
  return {
    q: one(raw.q).trim().slice(0, 50),
    status: (STATUSES as string[]).includes(status) ? (status as OrderStatus) : '',
    from: DATE.test(from) ? from : '',
    to: DATE.test(to) ? to : '',
  };
}

/** ISO instant → its Taipei calendar day 'YYYY-MM-DD'. */
export function taipeiDay(iso: string): string {
  return new Date(new Date(iso).getTime() + 8 * 3600_000).toISOString().slice(0, 10);
}

/** Matches order number, member name or an item name; dates compare by Taipei day. */
export function filterOrders(rows: AdminOrderRow[], f: OrderFilters): AdminOrderRow[] {
  const q = f.q.toLowerCase();
  return rows.filter(({ order, customerName }) => {
    if (f.status && order.status !== f.status) return false;
    const day = taipeiDay(order.createdAt);
    if (f.from && day < f.from) return false;
    if (f.to && day > f.to) return false;
    if (!q) return true;
    return [order.number, customerName, ...order.items.map((i) => i.name)].some((s) => s.toLowerCase().includes(q));
  });
}

export function hasFilters(f: OrderFilters): boolean {
  return Boolean(f.q || f.status || f.from || f.to);
}

/** Query string for the export link and pagination; empty fields are left out. */
export function filtersQuery(f: OrderFilters): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : '';
}
