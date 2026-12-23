import type { ProductWithStock } from '@/types/domain';

/** 3.2 (#86) AC-3: what a saved product shows in 我的收藏, and whether it can go in the cart. */
export type FavoriteState = { kind: 'on_sale'; label: string; canBuy: true } | { kind: 'sold_out' | 'off_sale'; label: string; canBuy: false };

export function favoriteState(p: Pick<ProductWithStock, 'isActive' | 'available'>): FavoriteState {
  if (!p.isActive) return { kind: 'off_sale', label: '已下架', canBuy: false };
  if (p.available <= 0) return { kind: 'sold_out', label: '已售完', canBuy: false };
  return { kind: 'on_sale', label: p.available <= 3 ? `只剩 ${p.available} 份` : '現貨供應', canBuy: true };
}

/** Only same-site relative paths come back after saving; anything else returns to the product list. */
export function safeBack(back: string | null | undefined): string {
  return back && back.startsWith('/') && !back.startsWith('//') && !back.startsWith('/\\') ? back : '/products';
}
