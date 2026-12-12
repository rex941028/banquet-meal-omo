'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireRole } from '@/lib/auth/session';
import { getRepo } from '@/lib/data';

export type ReviewActionState = { ok: boolean; message: string; at: number } | null;

const reviewSchema = z.object({
  orderId: z.string().uuid('訂單編號格式錯誤'),
  productId: z.string().uuid('商品編號格式錯誤'),
  rating: z.coerce.number().int().min(1, '請選擇 1 至 5 顆星').max(5, '請選擇 1 至 5 顆星'),
  comment: z
    .string()
    .transform((s) => s.trim())
    .refine((s) => s.length >= 2 && s.length <= 300, '評價內容請輸入 2 至 300 字'),
});

export async function submitReviewAction(_prev: ReviewActionState, formData: FormData): Promise<ReviewActionState> {
  const member = await requireRole(['customer', 'staff', 'admin'], '/account');
  const parsed = reviewSchema.safeParse({
    orderId: formData.get('orderId'),
    productId: formData.get('productId'),
    rating: formData.get('rating'),
    comment: formData.get('comment'),
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? '請確認評價內容', at: Date.now() };
  }

  const res = await getRepo().submitReview({
    orderId: parsed.data.orderId,
    productId: parsed.data.productId,
    memberId: member.id,
    rating: parsed.data.rating,
    comment: parsed.data.comment,
  });

  if (!res.ok) {
    return { ok: false, message: res.message, at: Date.now() };
  }

  revalidatePath(`/account/orders/${parsed.data.orderId}`);
  revalidatePath('/', 'layout');
  return { ok: true, message: '感謝你的好評回饋，評價已公開顯示！', at: Date.now() };
}
