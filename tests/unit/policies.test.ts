import { beforeEach, describe, expect, it } from 'vitest';
import { memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { DEMO_MEMBERS } from '@/lib/data/seed';
import { POLICIES, POLICY_VERSION } from '@/lib/content/policies';
import { PICKUP_DAYS } from '@/lib/orders/pickup-deadline';
import { REFUND_DAYS } from '@/lib/refunds/rules';

beforeEach(() => resetMemoryStore());

describe('[US-11.1] privacy policy, terms and return policy', () => {
  it('[US-11.1][AC-1] the three policies have full text and follow the rules the app enforces', () => {
    expect(POLICIES.map((p) => p.slug)).toEqual(['privacy', 'terms', 'returns']);
    for (const p of POLICIES) expect(p.sections.length, p.slug).toBeGreaterThanOrEqual(4);
    const text = (slug: string) => POLICIES.find((p) => p.slug === slug)!.sections.flatMap((s) => s.body).join('\n');
    expect(text('privacy')).toContain('個人資料保護法第 8 條');
    expect(text('returns')).toContain('不適用 7 天解除權');
    expect(text('returns')).toContain(`${REFUND_DAYS} 天內退款`);
    expect(text('terms')).toContain(`第 ${PICKUP_DAYS} 天結束前`);
    expect(POLICY_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('[US-11.1][AC-3] an order records the terms version and time it was agreed to', async () => {
    const product = (await memoryRepo.listProducts()).find((p) => p.available > 0)!;
    const res = await memoryRepo.placeOrder({
      memberId: DEMO_MEMBERS[0]!.id,
      lines: [{ slug: product.slug, qty: 1 }],
      usePoints: false,
      termsVersion: '2026-12-19',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.order.termsVersion).toBe('2026-12-19');
    expect(res.order.termsAcceptedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/);
    // A later policy version does not rewrite the old order.
    const again = await memoryRepo.getOrder(res.order.id);
    expect(again?.termsVersion).toBe('2026-12-19');
  });
});
