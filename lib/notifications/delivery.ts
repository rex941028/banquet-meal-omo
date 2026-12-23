// Notification delivery by LINE (4.1, #44). The database is the source of truth
// (notification_deliveries, claim_notification_deliveries,
// record_notification_delivery, retry_notification_delivery in
// supabase/migrations/20261219110000_notification_deliveries.sql); this module
// mirrors it for the demo data driver and holds the message text. Change both together.
import type { Notification } from '@/types/domain';

/** Minutes to wait after the 1st, 2nd and 3rd failed attempt; the 4th failure stops. */
export const RETRY_DELAYS_MIN = [5, 30, 120] as const;
/** A claimed row is leased this long in case the sender dies before reporting. */
export const CLAIM_LEASE_MIN = 10;

export type DeliveryStatus = 'pending' | 'sent' | 'failed' | 'skipped';
export type SendOutcome = { status: 'sent' } | { status: 'failed' | 'skipped'; error: string };

export const DELIVERY_STATUS_LABEL: Record<DeliveryStatus, string> = {
  pending: '等待發送',
  sent: '已送達',
  failed: '發送失敗',
  skipped: '未發送',
};

export const NOT_LINKED = '會員尚未連結 LINE';

/** What record_notification_delivery does with a failed attempt: retry later, or stop. */
export function afterFailure(attempts: number, now: Date): { status: 'pending'; nextAttemptAt: Date } | { status: 'failed' } {
  if (attempts > RETRY_DELAYS_MIN.length) return { status: 'failed' };
  const delay = RETRY_DELAYS_MIN[Math.max(attempts, 1) - 1]!;
  return { status: 'pending', nextAttemptAt: new Date(now.getTime() + delay * 60_000) };
}

/** Text shown in the notification center and sent by LINE. */
export const NOTIFICATION_TEXT: Record<Notification['kind'], string> = {
  ready_for_pickup: '已確認入帳，可到門市取貨',
  pickup_reminder: '取貨期限快到了，請在明天前到門市取貨',
  pickup_overdue: '已超過取貨期限，訂單改為逾期未取；常溫商品會在 15 天內退款',
  points_expiring: '有點數將在 30 天內到期，記得在到期前使用',
  back_in_stock: '你登記貨到通知的商品補貨了，數量有限，歡迎回來選購',
  lot_recall: '你取貨的商品批號已啟動召回，請先不要食用，門市會協助退款或更換',
  birthday_gift: '生日快樂！生日禮點數已經送到你的帳戶，下次訂購可以折抵',
  referral_reward: '推薦好禮：你和朋友各得推薦點數，已存入帳戶',
};

/** Where the message links to: the order page, the restocked product (US-12.3), or the account page. */
export function notificationPath(n: { kind?: Notification['kind']; orderId: string | null; productSlug?: string | null }): string {
  if (n.kind === 'back_in_stock') return n.productSlug ? `/products/${n.productSlug}` : '/products';
  return n.orderId ? `/account/orders/${n.orderId}` : '/account/points';
}

export function lineMessage(n: { kind: Notification['kind']; orderId: string | null; orderNumber: string | null; productSlug?: string | null }, siteUrl: string): string {
  const head = n.orderNumber ? `【喜宴好味】訂單 ${n.orderNumber}：` : '【喜宴好味】';
  return `${head}${NOTIFICATION_TEXT[n.kind]}\n${siteUrl}${notificationPath(n)}`;
}
