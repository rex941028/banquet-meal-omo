import 'server-only';
import { getRepo } from '@/lib/data';
import { buildInbox, unreadOf, type InboxItem } from './build';

/** Everything waiting now, and which of it this staff member has not read. */
export async function loadInbox(staffId: string): Promise<{ items: InboxItem[]; unread: InboxItem[] }> {
  const repo = getRepo();
  const [orders, alerts, chats, reviews, read] = await Promise.all([
    repo.listAllOrders(),
    repo.listStockAlerts(),
    repo.listChatTurns({ followupOnly: true, limit: 200 }),
    repo.listReviews({ includeHidden: false, limit: 200 }),
    repo.listInboxReads(staffId),
  ]);
  const items = buildInbox({ orders: orders.map((r) => r.order), alerts, chats, reviews });
  return { items, unread: unreadOf(items, new Set(read)) };
}
