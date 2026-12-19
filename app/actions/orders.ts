'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import type { CreateOrderErrorCode } from '@/types/contracts';
import { getRepo } from '@/lib/data';
import { getSession, requireRole } from '@/lib/auth/session';
import { readCart, writeCart } from '@/lib/cart/cookie';

export type CheckoutState = { error: string; code?: CreateOrderErrorCode | 'AUTH' | 'INVALID'; slug?: string } | null;

const schema = z.object({
  usePoints: z.enum(['on']).optional(),
});

/**
 * createOrder (contract in types/contracts.ts). Prices and points are
 * recomputed on the server — nothing from the form is trusted (rule 3).
 * Orders are picked up at the venue store and paid by bank transfer.
 */
export async function createOrder(_prev: CheckoutState, formData: FormData): Promise<CheckoutState> {
  const member = await getSession();
  if (!member) return { error: '請先完成手機驗證', code: 'AUTH' };

  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? '資料格式錯誤', code: 'INVALID' };
  const v = parsed.data;

  const lines = await readCart();
  const result = await getRepo().placeOrder({
    memberId: member.id,
    lines,
    usePoints: v.usePoints === 'on',
  });

  if (!result.ok) return { error: result.message, code: result.code, slug: result.slug };
  await writeCart([]);
  redirect(`/checkout/pay?order=${result.order.id}`);
}

const cancelSchema = z.object({ orderId: z.string().uuid() });

/**
 * US-04.4 AC-3: the member cancels their own order while the transfer is still
 * pending. The hold is released and spent points come back exactly once.
 * Redirects to the order page with ?cancel=ok | already | NOT_PENDING | NOT_FOUND.
 */
export async function cancelOrder(formData: FormData): Promise<void> {
  const parsed = cancelSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect('/account');
  const { orderId } = parsed.data;
  const member = await requireRole(['customer', 'staff', 'admin'], `/account/orders/${orderId}`);
  const res = await getRepo().cancelOrder(orderId, member.id);
  revalidatePath('/', 'layout');
  redirect(`/account/orders/${orderId}?cancel=${res.ok ? (res.alreadyCancelled ? 'already' : 'ok') : res.reason}`);
}
