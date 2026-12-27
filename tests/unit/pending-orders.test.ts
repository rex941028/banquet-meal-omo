import { beforeEach, describe, expect, it, vi } from 'vitest';
import { supabaseRepo } from '@/lib/data/supabase/repo';
import { filterOrders, parseOrderFilters } from '@/lib/orders/admin-filter';
import { loadInbox } from '@/lib/inbox/load';

type Row = Record<string, unknown>;
const orders = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[] }));

/** Answers the orders query the way PostgREST does: filter, then sort, then limit. */
function ordersQuery() {
  let status: string | null = null;
  let limit = 1000;
  const q = {
    select: () => q,
    order: () => q,
    eq: (_column: string, value: string) => {
      status = value;
      return q;
    },
    limit: (n: number) => {
      limit = n;
      return q;
    },
    then: (resolve: (r: { data: Row[]; error: null }) => unknown) => {
      const data = orders.rows
        .filter((r) => !status || r.status === status)
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
        .slice(0, limit);
      return Promise.resolve({ data, error: null }).then(resolve);
    },
  };
  return q;
}

vi.mock('server-only', () => ({}));
vi.mock('@/lib/data/supabase/server', () => ({ createServerSupabase: async () => ({ from: ordersQuery }), createServiceSupabase: () => ({}) }));
vi.mock('@/lib/data', () => ({
  getRepo: () => ({ ...supabaseRepo, listStockAlerts: async () => [], listChatTurns: async () => [], listReviews: async () => [], listInboxReads: async () => [] }),
}));

const row = (n: number, status: string): Row => ({ id: `o${n}`, number: `T-${n}`, status, created_at: new Date(Date.UTC(2026, 11, 22, 0, n)).toISOString() });

// Order 0 is the oldest and still unpaid; 100 newer ones were already picked up.
beforeEach(() => {
  orders.rows = [row(0, 'pending_payment'), ...Array.from({ length: 100 }, (_, i) => row(i + 1, 'picked_up'))];
});

describe('an unpaid order behind 100 newer ones', () => {
  it('[US-14.3][AC-1] is still in the notifications and counts as unread', async () => {
    const { items, unread } = await loadInbox('staff-1');
    expect(items.map((i) => i.href)).toEqual(['/admin/orders?q=T-0']);
    expect(unread).toHaveLength(1);
  });

  it('[US-14.3][AC-1] is found on the page the notification links to', async () => {
    const rows = filterOrders(await supabaseRepo.listAllOrders(), parseOrderFilters({ q: 'T-0' }));
    expect(rows.map((r) => r.order.number)).toEqual(['T-0']);
  });

  it('[US-14.3][AC-1] is listed once, newest first, when it is also among the latest', async () => {
    orders.rows.push(row(200, 'pending_payment'));
    const numbers = (await supabaseRepo.listAllOrders()).map((r) => r.order.number);
    expect(numbers.filter((n) => n === 'T-200')).toHaveLength(1);
    expect([numbers[0], numbers.at(-1)]).toEqual(['T-200', 'T-0']);
  });
});
