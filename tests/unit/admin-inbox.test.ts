import { beforeEach, describe, expect, it } from 'vitest';
import { memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { DEMO_MEMBERS } from '@/lib/data/seed';
import { badgeText, buildInbox, unreadOf } from '@/lib/inbox/build';
import type { StockAlert } from '@/lib/inventory/alerts';
import type { ChatTurn, Order, ProductReview } from '@/types/domain';

const now = new Date('2026-12-22T04:00:00Z');
const order = (id: string, status: Order['status'], createdAt: string) => ({ id, number: `T-${id}`, status, createdAt }) as Order;
const alert = (over: Partial<StockAlert>) => ({ kind: 'low_stock', level: 'low', productId: 'p1', productName: '紅蟳米糕', lotId: null, lotNo: null, locationId: null, qty: 2, safetyStock: 3, expiresOn: null, daysLeft: null, ...over }) as StockAlert;
const chat = (id: string, needsFollowup: boolean, followedUpAt: string | null) => ({ id, question: '想改取貨時間', needsFollowup, followedUpAt, createdAt: '2026-12-22T02:00:00Z' }) as ChatTurn;
const review = (id: string, createdAt: string, isHidden = false) => ({ id, productName: '佛跳牆', rating: 5, isHidden, createdAt }) as ProductReview;

const src = {
  orders: [order('a', 'pending_payment', '2026-12-22T03:00:00Z'), order('b', 'ready_for_pickup', '2026-12-22T03:30:00Z')],
  alerts: [alert({}), alert({ kind: 'expiring', level: 'd7', lotId: 'l1', lotNo: 'HXM-S01', daysLeft: 5 }), alert({ kind: 'expiring', level: 'd30', lotId: 'l2', lotNo: 'X', daysLeft: 20 })],
  chats: [chat('c1', true, null), chat('c2', true, '2026-12-22T02:30:00Z'), chat('c3', false, null)],
  reviews: [review('r1', '2026-12-21T00:00:00Z'), review('r2', '2026-11-01T00:00:00Z'), review('r3', '2026-12-21T00:00:00Z', true)],
};

beforeEach(() => resetMemoryStore());

describe('[US-14.3] back-office notifications', () => {
  it('[US-14.3][AC-1] lists pending transfers, low stock, lots expiring within 7 days, hand-offs and new reviews, typed and linked, newest first', () => {
    const items = buildInbox(src, now);
    expect(items.map((i) => `${i.type}:${i.href}`)).toEqual([
      'low_stock:/admin/alerts',
      'expiring:/admin/alerts',
      'transfer:/admin/orders?q=T-a',
      'handoff:/admin/chat',
      'review:/admin/reviews',
    ]);
    expect(items[1]!.title).toBe('紅蟳米糕 批號 HXM-S01 5 天後到期');
    // Low → out is a new state, so it is unread again.
    expect(buildInbox({ ...src, alerts: [alert({ level: 'out', qty: 0 })] }, now)[0]!.key).not.toBe(items[0]!.key);
  });

  it('[US-14.3][AC-2] no badge at zero', () => {
    expect(badgeText(0)).toBeNull();
    expect(badgeText(1)).toBe('1');
  });

  it('[US-14.3][AC-3] more than 99 shows 99+', () => {
    expect(badgeText(99)).toBe('99');
    expect(badgeText(100)).toBe('99+');
    const many = buildInbox({ ...src, orders: Array.from({ length: 120 }, (_, n) => order(String(n), 'pending_payment', now.toISOString())) }, now);
    expect(badgeText(unreadOf(many, new Set()).length)).toBe('99+');
  });

  it('[US-14.3][AC-4] reading one item or all of them lowers only this staff member\'s count', async () => {
    const items = buildInbox(src, now);
    const [a, b] = [DEMO_MEMBERS[2]!.id, DEMO_MEMBERS[1]!.id];
    await memoryRepo.markInboxRead(a, [items[0]!.key]);
    expect(unreadOf(items, new Set(await memoryRepo.listInboxReads(a)))).toHaveLength(items.length - 1);
    expect(unreadOf(items, new Set(await memoryRepo.listInboxReads(b)))).toHaveLength(items.length);
    await memoryRepo.markInboxRead(a, items.map((i) => i.key));
    await memoryRepo.markInboxRead(a, items.map((i) => i.key));
    expect(unreadOf(items, new Set(await memoryRepo.listInboxReads(a)))).toHaveLength(0);
    expect(await memoryRepo.listInboxReads(a)).toHaveLength(items.length);
    expect(await memoryRepo.listInboxReads(b)).toHaveLength(0);
  });
});
