import { describe, expect, it } from 'vitest';
import { checkoutStepStates } from '@/lib/checkout/steps';
import { orderProgress } from '@/lib/orders/progress';

const base = { createdAt: '2026-12-19T02:15:00Z', pickedUpAt: null };

describe('[3.3] member order progress', () => {
  it('[3.3][AC-1] a pending order shows 訂單成立 done and 確認入帳 as current', () => {
    const nodes = orderProgress({ ...base, status: 'pending_payment' })!;
    expect(nodes.map((n) => n.state)).toEqual(['done', 'current', 'todo', 'todo']);
    expect(nodes[0]!.at).toBe(base.createdAt);
  });
  it('[3.3][AC-1] a confirmed order is ready for pickup', () => {
    expect(orderProgress({ ...base, status: 'ready_for_pickup' })!.map((n) => n.state)).toEqual(['done', 'done', 'current', 'todo']);
  });
  it('[3.3][AC-1] a picked-up order is all done and carries the pickup time', () => {
    const nodes = orderProgress({ ...base, status: 'picked_up', pickedUpAt: '2026-12-20T03:00:00Z' })!;
    expect(nodes.every((n) => n.state === 'done')).toBe(true);
    expect(nodes[3]!.at).toBe('2026-12-20T03:00:00Z');
  });
  it('[3.3][AC-1] cancelled and refunded orders have no progress', () => {
    expect(orderProgress({ ...base, status: 'cancelled' })).toBeNull();
    expect(orderProgress({ ...base, status: 'refunded' })).toBeNull();
  });
});

describe('checkout stepper position', () => {
  it('[31.2][AC-1] marks earlier steps done and the current one current', () => {
    expect(checkoutStepStates(1)).toEqual(['current', 'todo', 'todo', 'todo']);
    expect(checkoutStepStates(3)).toEqual(['done', 'done', 'current', 'todo']);
  });
  it('[31.2][AC-1] marks every step done once the order is complete', () => {
    expect(checkoutStepStates(4)).toEqual(['done', 'done', 'done', 'done']);
  });
});
