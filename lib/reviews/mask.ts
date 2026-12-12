import type { OrderStatus } from '@/types/domain';

const REVIEWABLE_STATUSES = new Set<OrderStatus>([
  'paid',
  'preparing',
  'shipped',
  'delivered',
  'ready_for_pickup',
  'picked_up',
]);

export function isReviewableStatus(status: OrderStatus): boolean {
  return REVIEWABLE_STATUSES.has(status);
}

/**
 * Masks member display names for public reviews so phone numbers and full names
 * are never exposed on the storefront.
 */
export function maskAuthorName(displayName: string): string {
  const trimmed = displayName.trim();
  const chars = Array.from(trimmed);
  if (chars.length === 0) return '貴賓';
  if (chars.length === 1) return `${chars[0]}○`;
  if (chars.length === 2) return `${chars[0]}○`;
  return `${chars[0]}${'○'.repeat(chars.length - 2)}${chars[chars.length - 1]}`;
}
