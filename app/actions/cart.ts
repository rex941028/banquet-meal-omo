'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getRepo } from '@/lib/data';
import { readCart, writeCart } from '@/lib/cart/cookie';
import { BANQUET_BUNDLES } from '@/lib/products/bundles';

export type CartActionState = { ok: boolean; message: string; at: number } | null;

const slugSchema = z.string().regex(/^[a-z0-9-]+$/);

export async function addToCart(_prev: CartActionState, formData: FormData): Promise<CartActionState> {
  const slug = slugSchema.safeParse(formData.get('slug'));
  if (!slug.success) return { ok: false, message: '找不到商品', at: Date.now() };
  const product = await getRepo().getProduct(slug.data);
  if (!product || !product.isActive) return { ok: false, message: '這項商品目前沒有販售', at: Date.now() };

  const cart = await readCart();
  const current = cart.find((l) => l.slug === slug.data)?.qty ?? 0;
  if (current + 1 > product.available) {
    return { ok: false, message: `${product.name}目前只剩 ${product.available} 份，已全部放進購物車`, at: Date.now() };
  }
  const next = current > 0 ? cart.map((l) => (l.slug === slug.data ? { ...l, qty: l.qty + 1 } : l)) : [...cart, { slug: slug.data, qty: 1 }];
  await writeCart(next);
  revalidatePath('/', 'layout');
  return { ok: true, message: `已加入購物車（${current + 1} 份）`, at: Date.now() };
}

export async function addBundleToCart(_prev: CartActionState, formData: FormData): Promise<CartActionState> {
  const bundleId = String(formData.get('bundleId') ?? '');
  const bundle = BANQUET_BUNDLES.find((b) => b.id === bundleId);
  if (!bundle) return { ok: false, message: '找不到此精選套餐', at: Date.now() };

  const products = await getRepo().listProducts();
  const bySlug = new Map(products.filter((p) => p.isActive).map((p) => [p.slug, p]));
  const cart = [...(await readCart())];

  let addedCount = 0;
  const skippedNames: string[] = [];

  for (const slug of bundle.slugs) {
    const product = bySlug.get(slug);
    if (!product || product.available <= 0) {
      if (product) skippedNames.push(product.name);
      continue;
    }
    const existing = cart.find((l) => l.slug === slug);
    const currQty = existing?.qty ?? 0;
    if (currQty + 1 > product.available) {
      skippedNames.push(product.name);
      continue;
    }
    if (existing) {
      existing.qty += 1;
    } else {
      cart.push({ slug, qty: 1 });
    }
    addedCount += 1;
  }

  if (addedCount === 0) {
    return { ok: false, message: `${bundle.name}內的菜色目前皆已售完或已達購物車上限`, at: Date.now() };
  }

  await writeCart(cart);
  revalidatePath('/', 'layout');
  const note = skippedNames.length > 0 ? `（${skippedNames.join('、')}已達庫存上限未加入）` : '，已達免運門檻！';
  return { ok: true, message: `已加入「${bundle.name}」共 ${addedCount} 道菜${note}`, at: Date.now() };
}

export async function setCartQty(formData: FormData): Promise<void> {
  const slug = slugSchema.safeParse(formData.get('slug'));
  const qty = z.coerce.number().int().min(0).max(99).safeParse(formData.get('qty'));
  if (!slug.success || !qty.success) return;
  const product = await getRepo().getProduct(slug.data);
  const capped = product ? Math.min(qty.data, product.available) : 0;
  const cart = await readCart();
  await writeCart(cart.map((l) => (l.slug === slug.data ? { ...l, qty: capped } : l)));
  revalidatePath('/', 'layout');
}
