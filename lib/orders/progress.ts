import type { Order, OrderStatus } from '@/types/domain';

/**
 * Horizontal order progress for the member's order page (spec 11.3, issue #22):
 * 訂單成立 → 確認入帳 → 可取貨 → 已取貨. Pure; cancelled and refunded orders get no progress.
 */
export type ProgressKey = 'created' | 'paid' | 'ready' | 'pickedUp';
export type ProgressState = 'done' | 'current' | 'todo';

export interface ProgressNode {
  key: ProgressKey;
  label: string;
  state: ProgressState;
  /** ISO time shown under the node, when known. */
  at: string | null;
}

const LABELS: Record<ProgressKey, string> = { created: '訂單成立', paid: '確認入帳', ready: '可取貨', pickedUp: '已取貨' };
const KEYS: ProgressKey[] = ['created', 'paid', 'ready', 'pickedUp'];

/** Index of the current node; past the end (4) means everything is done; -1 means no progress. */
export function currentNode(status: OrderStatus): number {
  switch (status) {
    case 'pending_payment':
      return 1; // order exists, waiting for the transfer to be confirmed
    case 'ready_for_pickup':
      return 2; // confirming the transfer makes the order ready at once
    case 'picked_up':
      return 4;
    default:
      return -1;
  }
}

export function orderProgress(order: Pick<Order, 'status' | 'createdAt' | 'pickedUpAt'>): ProgressNode[] | null {
  const cur = currentNode(order.status);
  if (cur < 0) return null;
  return KEYS.map((key, i) => {
    const state: ProgressState = i < cur ? 'done' : i === cur ? 'current' : 'todo';
    const at = key === 'created' ? order.createdAt : key === 'pickedUp' ? order.pickedUpAt : null;
    return { key, label: LABELS[key], state, at };
  });
}
