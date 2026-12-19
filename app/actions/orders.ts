'use server';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import type { CreateOrderErrorCode } from '@/types/contracts';
import { getRepo } from '@/lib/data';
import { getSession } from '@/lib/auth/session';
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
