import { beforeEach, describe, expect, it } from 'vitest';
import { memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { DEMO_MEMBERS } from '@/lib/data/seed';
import { favoriteState, safeBack } from '@/lib/favorites/rules';

const shopper = DEMO_MEMBERS[0]!;
const other = DEMO_MEMBERS[1]!;
const admin = DEMO_MEMBERS[2]!;

async function product(slug: string) {
  const p = await memoryRepo.getProduct(slug);
  if (!p) throw new Error(`missing ${slug}`);
  return p;
}

/** Empties every lot of the product so it reads as sold out. */
async function sellOut(productId: string) {
  for (const lot of (await memoryRepo.listLots()).filter((l) => l.productId === productId && l.qty > 0)) {
    expect(await memoryRepo.adjustStock(lot.id, -lot.qty, '測試售完', admin.id)).toEqual({ ok: true });
  }
}

beforeEach(() => resetMemoryStore());

describe('[3.2] favorites', () => {
  it('[3.2][AC-1] a saved dish shows in 我的收藏 with its current price and stock, newest first', async () => {
    const a = await product('ec-sp-001');
    const b = await product('ec-sp-002');
    expect(await memoryRepo.setFavorite(shopper.id, a.id, true)).toEqual({ ok: true });
    await new Promise((r) => setTimeout(r, 5));
    expect(await memoryRepo.setFavorite(shopper.id, b.id, true)).toEqual({ ok: true });

    const list = await memoryRepo.listFavorites(shopper.id);
    expect(list.map((f) => f.product.slug)).toEqual(['ec-sp-002', 'ec-sp-001']);
    expect(list[1]!.product.price).toBe(a.price);
    expect(list[1]!.product.available).toBe(a.available);
    expect(favoriteState(list[1]!.product)).toMatchObject({ kind: 'on_sale', canBuy: true });
  });

  it('[3.2][AC-1] the list follows price changes and saving twice keeps one row', async () => {
    const a = await product('ec-sp-004');
    await memoryRepo.setFavorite(shopper.id, a.id, true);
    await memoryRepo.setFavorite(shopper.id, a.id, true);
    await memoryRepo.updateProduct('ec-sp-004', { ...a, price: a.price + 100 });
    const list = await memoryRepo.listFavorites(shopper.id);
    expect(list).toHaveLength(1);
    expect(list[0]!.product.price).toBe(a.price + 100);
  });

  it('[3.2][AC-1] each member only sees their own favorites', async () => {
    const a = await product('ec-sp-001');
    await memoryRepo.setFavorite(shopper.id, a.id, true);
    expect(await memoryRepo.listFavorites(other.id)).toEqual([]);
  });

  it('[3.2][AC-2] after logging in, only same-site paths are used to return to the page', () => {
    expect(safeBack('/products/ec-sp-001')).toBe('/products/ec-sp-001');
    expect(safeBack('/products?cat=%E7%94%9C%E9%BB%9E')).toBe('/products?cat=%E7%94%9C%E9%BB%9E');
    expect(safeBack('https://evil.example/')).toBe('/products');
    expect(safeBack('//evil.example/')).toBe('/products');
    expect(safeBack('/\\evil.example')).toBe('/products');
    expect(safeBack('/\t/evil.example')).toBe('/products');
    expect(safeBack(null)).toBe('/products');
  });

  it('[3.2][AC-3] a sold-out dish is marked 已售完 and cannot go in the cart', async () => {
    const a = await product('ec-sp-001');
    await memoryRepo.setFavorite(shopper.id, a.id, true);
    await sellOut(a.id);
    const [f] = await memoryRepo.listFavorites(shopper.id);
    expect(f!.product.available).toBe(0);
    expect(favoriteState(f!.product)).toEqual({ kind: 'sold_out', label: '已售完', canBuy: false });
  });

  it('[3.2][AC-3] a dish taken off sale stays listed as 已下架 and can be removed', async () => {
    const a = await product('ec-sp-002');
    await memoryRepo.setFavorite(shopper.id, a.id, true);
    expect(await memoryRepo.setProductActive('ec-sp-002', false)).toEqual({ ok: true });

    const [f] = await memoryRepo.listFavorites(shopper.id);
    expect(f!.product.slug).toBe('ec-sp-002');
    expect(favoriteState(f!.product)).toEqual({ kind: 'off_sale', label: '已下架', canBuy: false });

    expect(await memoryRepo.setFavorite(shopper.id, a.id, false)).toEqual({ ok: true });
    expect(await memoryRepo.listFavorites(shopper.id)).toEqual([]);
  });

  it('[3.2][AC-3] a dish that is not on sale cannot be newly saved', async () => {
    const draft = await product('wu-liu-ju');
    expect(draft.isActive).toBe(false);
    expect(await memoryRepo.setFavorite(shopper.id, draft.id, true)).toEqual({ ok: false, message: '這項商品目前沒有販售，不能收藏' });
    expect(await memoryRepo.setFavorite(shopper.id, 'no-such-product', true)).toMatchObject({ ok: false });
    expect(await memoryRepo.listFavorites(shopper.id)).toEqual([]);
  });
});
