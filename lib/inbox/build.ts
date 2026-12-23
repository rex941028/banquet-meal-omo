// Back-office notifications (補充 US-14.3, #137). The list is built from what is waiting right now;
// only each staff member's read marks are stored (admin_inbox_reads, one row per item they read).
import type { ChatTurn, Order, ProductReview } from '@/types/domain';
import type { StockAlert } from '@/lib/inventory/alerts';

export type InboxType = 'transfer' | 'low_stock' | 'expiring' | 'handoff' | 'review';

export const INBOX_TYPE_LABEL: Record<InboxType, string> = {
  transfer: '待確認轉帳',
  low_stock: '低庫存',
  expiring: '批號將到期',
  handoff: '客服轉真人',
  review: '新評價',
};

export interface InboxItem {
  /** Stable per thing and state, so a new state (e.g. low → out) is unread again. */
  key: string;
  type: InboxType;
  title: string;
  /** When it happened; stock alerts are a state, not an event, and have none. */
  at: string | null;
  href: string;
}

/** New reviews stay in the list this long. */
export const REVIEW_DAYS = 14;

export function buildInbox(
  src: { orders: Order[]; alerts: StockAlert[]; chats: ChatTurn[]; reviews: ProductReview[] },
  now = new Date(),
): InboxItem[] {
  const items: InboxItem[] = [];
  for (const o of src.orders) {
    if (o.status !== 'pending_payment') continue;
    items.push({ key: `transfer:${o.id}`, type: 'transfer', title: `訂單 ${o.number} 等待確認入帳`, at: o.createdAt, href: `/admin/orders?q=${encodeURIComponent(o.number)}` });
  }
  for (const a of src.alerts) {
    if (a.kind === 'low_stock') {
      items.push({ key: `low:${a.productId}:${a.level}`, type: 'low_stock', title: `${a.productName} ${a.level === 'out' ? '已無庫存' : `只剩 ${a.qty} 份`}`, at: null, href: '/admin/alerts' });
    } else if (a.level === 'expired' || a.level === 'd7') {
      items.push({
        key: `lot:${a.lotId}:${a.level}`,
        type: 'expiring',
        title: `${a.productName} 批號 ${a.lotNo} ${a.level === 'expired' ? '已過期' : `${a.daysLeft} 天後到期`}`,
        at: null,
        href: '/admin/alerts',
      });
    }
  }
  for (const c of src.chats) {
    if (!c.needsFollowup || c.followedUpAt) continue;
    items.push({ key: `handoff:${c.id}`, type: 'handoff', title: `顧客要找真人：「${c.question.slice(0, 30)}」`, at: c.createdAt, href: '/admin/chat' });
  }
  const since = now.getTime() - REVIEW_DAYS * 86_400_000;
  for (const r of src.reviews) {
    if (r.isHidden || new Date(r.createdAt).getTime() < since) continue;
    items.push({ key: `review:${r.id}`, type: 'review', title: `${r.productName} 收到 ${r.rating} 星評價`, at: r.createdAt, href: '/admin/reviews' });
  }
  // Newest first; states with no time come first because they are true now.
  return items.sort((a, b) => (b.at ?? '9999').localeCompare(a.at ?? '9999'));
}

export const unreadOf = (items: InboxItem[], read: Set<string>): InboxItem[] => items.filter((i) => !read.has(i.key));

/** AC-2 / AC-3: no badge at 0; 99+ past 99. */
export const badgeText = (count: number): string | null => (count <= 0 ? null : count > 99 ? '99+' : String(count));
