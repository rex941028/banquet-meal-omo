import type { BadgeTone } from '@/components/ui/badge';
import type { Order, OrderStatus } from '@/types/domain';

export const STATUS_LABEL: Record<OrderStatus, string> = {
  pending_payment: '待轉帳確認',
  ready_for_pickup: '可取貨',
  picked_up: '已取貨',
  returned: '已退貨',
  overdue: '逾期未取',
  cancelled: '已取消',
  refunded: '已退款',
};

export const STATUS_TONE: Record<OrderStatus, BadgeTone> = {
  pending_payment: 'neutral',
  ready_for_pickup: 'warning',
  picked_up: 'success',
  returned: 'neutral',
  overdue: 'neutral',
  cancelled: 'neutral',
  refunded: 'neutral',
};

export interface TimelineStep {
  label: string;
  note: string;
  done: boolean;
}

/** Order progress for the member's order page (spec 11.3). */
export function orderTimeline(order: Order): TimelineStep[] {
  const rank = (s: OrderStatus) => ({ pending_payment: 0, ready_for_pickup: 1, picked_up: 2, returned: 2, overdue: -1, cancelled: -1, refunded: -1 })[s];
  const r = rank(order.status);
  return [
    { label: '已確認入帳', note: '', done: r >= 1 },
    { label: '可取貨', note: '到門市出示取貨 QR', done: r >= 1 },
    { label: '已取貨', note: '', done: r >= 2 },
  ];
}
