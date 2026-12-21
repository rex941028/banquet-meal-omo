import { describe, expect, it } from 'vitest';
import { cancelNotice } from '@/lib/orders/cancel-notice';

describe('[US-04.4] cancel notice on the order page', () => {
  it('[US-04.4][AC-3] says the points came back when the order used points', () => {
    expect(cancelNotice('ok', 120)).toMatchObject({ tone: 'success', title: '訂單已取消' });
    expect(cancelNotice('ok', 120)?.body).toContain('120 點已退回');
    expect(cancelNotice('ok', 0)?.body).not.toContain('點');
  });

  it('[US-04.4][AC-3] a second cancel says it was already cancelled and returns nothing again', () => {
    expect(cancelNotice('already', 120)?.body).toContain('不會重複退回');
  });

  it('[US-04.4][AC-3] a confirmed order cannot be cancelled online, and unknown codes show nothing', () => {
    expect(cancelNotice('NOT_PENDING', 0)?.tone).toBe('warning');
    expect(cancelNotice(undefined, 0)).toBeNull();
    expect(cancelNotice('weird', 0)).toBeNull();
  });
});
