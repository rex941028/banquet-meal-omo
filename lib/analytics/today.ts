import type { AnalyticsSource, TodayAlert } from '@/types/analytics';
import { daysBetween, tpeDay } from './metrics';

/**
 * 補充 US-13.4: what the back office must handle today, most urgent first.
 * Adapted from the Innovation-Design 揪居家「即時總覽」alert bar. Pure.
 */
export function todayAlerts(src: AnalyticsSource, now = new Date()): TodayAlert[] {
  const today = tpeDay(now);
  const list: TodayAlert[] = [];
  const add = (a: TodayAlert) => {
    if (a.count > 0) list.push(a);
  };

  const pending = src.orders.filter((o) => o.status === 'pending_payment');
  const expiringHold = pending.filter((o) => o.expiresAt && new Date(o.expiresAt).getTime() - now.getTime() < 3 * 3_600_000);
  add({
    key: 'pending',
    tone: expiringHold.length ? 'danger' : 'warning',
    title: '待確認轉帳',
    detail: expiringHold.length ? `其中 ${expiringHold.length} 筆保留不到 3 小時，先對帳` : '對完帳後按「確認入帳」，顧客才會拿到取貨碼',
    count: pending.length,
    href: '/admin/orders?status=pending_payment',
  });

  const ready = src.orders.filter((o) => o.status === 'ready_for_pickup' && o.pickupDueAt);
  const dueToday = ready.filter((o) => tpeDay(o.pickupDueAt as string) <= today);
  add({ key: 'due', tone: 'danger', title: '今天是取貨最後一天', detail: '過了今天會轉為逾期；可以先打電話提醒', count: dueToday.length, href: '/admin/orders?status=ready_for_pickup' });
  add({
    key: 'ready',
    tone: 'info',
    title: '等待取貨',
    detail: '已確認入帳、還沒來拿的訂單',
    count: ready.length - dueToday.length,
    href: '/admin/orders?status=ready_for_pickup',
  });

  const refundsDue = src.refunds.filter((r) => r.refundedAt === null && daysBetween(today, tpeDay(r.dueAt)) <= 3);
  add({ key: 'refunds', tone: 'danger', title: '3 天內到期的退款', detail: '依消保法要在 15 天內退款，退完到門市頁標記', count: refundsDue.length, href: '/store/refunds' });

  // 30.3: the same alerts as the 效期與庫存警示 page, so the two never disagree.
  const count = (levels: string[]) => src.stockAlerts.filter((a) => levels.includes(a.level)).length;
  add({ key: 'expired', tone: 'danger', title: '已過期的批號', detail: '已不能出貨，到警示頁確認後報廢', count: count(['expired']), href: '/admin/alerts' });
  add({ key: 'expiry', tone: 'warning', title: '7 天內到期的批號', detail: '考慮促銷或下架，到期後不能出貨', count: count(['d7']), href: '/admin/alerts' });
  const out = count(['out']);
  add({
    key: 'low',
    tone: 'warning',
    title: '低於安全庫存',
    detail: out ? `其中 ${out} 項已售完；安全庫存可在警示頁調整` : '門市可賣的份數低於安全庫存，記得補貨',
    count: count(['out', 'low']),
    href: '/admin/alerts',
  });

  add({ key: 'chat', tone: 'info', title: 'AI 客服待跟進', detail: '小約答不出來、顧客要找真人的對話', count: src.openChatFollowups, href: '/admin/chat' });

  const rank = { danger: 0, warning: 1, info: 2, success: 3 } as const;
  return list.sort((a, b) => rank[a.tone] - rank[b.tone]);
}
