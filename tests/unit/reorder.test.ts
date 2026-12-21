import { describe, expect, it } from 'vitest';
import type { OrderItem, ProductWithStock } from '@/types/domain';
import { parseReorderNotice, planReorder, reorderNotice } from '@/lib/orders/reorder';

const p = (slug: string, available: number, isActive = true) =>
  ({ id: `id-${slug}`, slug, name: `菜-${slug}`, available, isActive, status: 'ready' }) as unknown as ProductWithStock;
const item = (slug: string, qty: number, name = `菜-${slug}`): OrderItem => ({ productId: `id-${slug}`, name, qty, unitPrice: 100 });

describe('[補充][US-12.5] reorder an old order', () => {
  it('[補充][US-12.5][AC-1] puts every sellable item back at its old quantity', () => {
    const plan = planReorder([item('soup', 2), item('rice', 1)], [p('soup', 10), p('rice', 5)], []);
    expect(plan.cart).toEqual([
      { slug: 'soup', qty: 2 },
      { slug: 'rice', qty: 1 },
    ]);
    expect(plan.skipped).toEqual([]);
    expect(reorderNotice(plan, [p('soup', 10), p('rice', 5)])).toEqual({ addedUnits: 3, skipped: [] });
  });

  it('[補充][US-12.5][AC-1] adds to what is already in the cart and merges repeated lines', () => {
    const plan = planReorder([item('soup', 1), item('soup', 2)], [p('soup', 10)], [{ slug: 'soup', qty: 4 }]);
    expect(plan.cart).toEqual([{ slug: 'soup', qty: 7 }]);
    expect(plan.added).toEqual([{ slug: 'soup', qty: 3 }]);
  });

  it('[補充][US-12.5][AC-2] skips sold-out and inactive items, caps short stock and says why', () => {
    const products = [p('soup', 1), p('gone', 0), p('hidden', 9, false), p('rice', 5)];
    const plan = planReorder([item('soup', 3), item('gone', 2), item('hidden', 1), item('rice', 2), item('deleted', 4, '已刪除的菜')], products, [
      { slug: 'rice', qty: 4 },
    ]);
    expect(plan.cart).toEqual([
      { slug: 'rice', qty: 5 },
      { slug: 'soup', qty: 1 },
    ]);
    const notice = reorderNotice(plan, products);
    expect(notice.addedUnits).toBe(2);
    expect(notice.skipped).toEqual([
      { name: '菜-soup', text: '庫存不足，只加入 1 份（原本 3 份）' },
      { name: '菜-gone', text: '目前售完，沒有加入（原本 2 份）' },
      { name: '菜-hidden', text: '已下架，沒有加入（原本 1 份）' },
      { name: '菜-rice', text: '庫存不足，只加入 1 份（原本 2 份）' },
      { name: '已刪除的菜', text: '已下架，沒有加入（原本 4 份）' },
    ]);
  });

  it('[補充][US-12.5][AC-2] never goes over the 99-unit cart line limit', () => {
    const plan = planReorder([item('soup', 50)], [p('soup', 500)], [{ slug: 'soup', qty: 60 }]);
    expect(plan.cart).toEqual([{ slug: 'soup', qty: 99 }]);
    expect(plan.skipped[0]).toMatchObject({ reason: 'reduced', added: 39 });
  });

  it('[補充][US-12.5][AC-2] a tampered or broken notice cookie shows nothing', () => {
    expect(parseReorderNotice(undefined)).toBeNull();
    expect(parseReorderNotice('not json')).toBeNull();
    expect(parseReorderNotice(JSON.stringify({ addedUnits: -1, skipped: [] }))).toBeNull();
    expect(parseReorderNotice(JSON.stringify({ addedUnits: 2, skipped: [{ name: 'a', text: 'b' }] }))).toEqual({ addedUnits: 2, skipped: [{ name: 'a', text: 'b' }] });
  });
});
