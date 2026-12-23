import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { addBlockedReason, cardBadge, hotProductIds, splitName } from '@/lib/products/card';
import { ProductVisual } from '@/components/common/product-visual';

const none = new Set<string>();
const p = (over: Partial<{ id: string; available: number; preorder: { campaignId: string; title: string; closesAt: string; remaining: number } }> = {}) => ({
  id: 'p1',
  available: 20,
  ...over,
});

describe('US-12.6 menu card', () => {
  it('[US-12.6][AC-1] splits 「標語・菜名」 and shows at most one badge, most urgent first', () => {
    expect(splitName('金玉滿盤・蒜蒸蝦')).toEqual({ tagline: '金玉滿盤', dish: '蒜蒸蝦' });
    expect(splitName('紅蟳米糕')).toEqual({ tagline: null, dish: '紅蟳米糕' });
    expect(splitName('・怪名')).toEqual({ tagline: null, dish: '・怪名' });

    const pre = { campaignId: 'c1', title: '年菜', closesAt: '2027-01-20', remaining: 5 };
    const hot = new Set(['p1']);
    expect(cardBadge(p(), none)).toBeNull();
    expect(cardBadge(p(), hot)).toEqual({ text: '熱銷', tone: 'hot' });
    expect(cardBadge(p({ preorder: pre }), hot)).toEqual({ text: '年菜預購', tone: 'preorder' });
    expect(cardBadge(p({ available: 2, preorder: pre }), hot)).toEqual({ text: '只剩 2 份', tone: 'low' });
    // Shelf stock gone but the preorder is still open: it can be ordered, so not 已售完.
    expect(cardBadge(p({ available: 0, preorder: pre }), hot)).toEqual({ text: '年菜預購', tone: 'preorder' });
  });

  it('[US-12.6][AC-1] 熱銷 = top 3 by portions in paid orders of the last 30 days, refunds and returns left out', () => {
    const now = new Date('2026-12-22T04:00:00Z');
    const o = (status: string, createdAt: string, items: [string, number][]) => ({
      status: status as never,
      createdAt,
      items: items.map(([productId, qty]) => ({ productId, qty })) as never,
    });
    const ids = hotProductIds(
      [
        o('ready_for_pickup', '2026-12-20T00:00:00Z', [['a', 5], ['b', 4]]),
        o('picked_up', '2026-12-10T00:00:00Z', [['c', 3], ['d', 3]]),
        o('pending_payment', '2026-12-21T00:00:00Z', [['e', 99]]),
        o('refunded', '2026-12-21T00:00:00Z', [['f', 99]]),
        o('returned', '2026-12-21T00:00:00Z', [['h', 99]]),
        o('ready_for_pickup', '2026-11-01T00:00:00Z', [['g', 99]]),
      ],
      now,
    );
    expect([...ids]).toEqual(['a', 'b', 'c']);
  });

  it('[US-12.6][AC-3] sold out shows 已售完 and gives the reason the add button is off', () => {
    expect(cardBadge(p({ available: 0 }), new Set(['p1']))).toEqual({ text: '已售完', tone: 'soldout' });
    expect(addBlockedReason({ name: '東坡肉', available: 0 })).toBe('東坡肉 已售完，暫時不能加入購物車');
    expect(addBlockedReason({ name: '東坡肉', available: 1 })).toBeNull();
  });

  it('[US-12.6][AC-4] no photo → brand-colour block with the dish name that fills the fixed frame', () => {
    const html = renderToStaticMarkup(createElement(ProductVisual, { product: { name: '佛跳牆', tone: '#123456', imageUrl: null }, brand: true }));
    expect(html).toContain('data-testid="photo-placeholder"');
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="佛跳牆"');
    expect(html).toMatch(/class="[^"]*\bbg-primary\b[^"]*\bh-full w-full\b|class="[^"]*\bh-full w-full\b[^"]*\bbg-primary\b/);
    expect(html).not.toContain('#123456');
    const photo = renderToStaticMarkup(createElement(ProductVisual, { product: { name: '佛跳牆', tone: '#123456', imageUrl: '/products/x.jpg' }, brand: true }));
    expect(photo).toContain('src="/products/x.jpg"');
    expect(photo).toContain('h-full w-full');
  });
});
