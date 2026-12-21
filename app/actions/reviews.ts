'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { checkReviewInput, HIDE_REASON_MAX_LENGTH, REPLY_MAX_LENGTH, REVIEW_MAX_LENGTH } from '@/lib/reviews/rules';

const reviewSchema = z.object({
  orderId: z.string().uuid(),
  productId: z.string().uuid(),
  rating: z.string().max(2).optional(),
  // A little room over the limit so an over-long text gets the friendly TOO_LONG message.
  body: z.string().max(REVIEW_MAX_LENGTH * 4).default(''),
});

/**
 * 21.3: the member rates a dish of an order they picked up. The member comes
 * from the session; the database checks ownership, pickup and the product
 * again. Redirects back to the order with ?review=ok | updated | <code>.
 */
export async function submitReview(formData: FormData): Promise<void> {
  const parsed = reviewSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect('/account?reorder=NOT_FOUND');
  const { orderId, productId, rating, body } = parsed.data;
  const member = await requireRole(['customer', 'staff', 'admin'], `/account/orders/${orderId}`);
  const back = (code: string) => redirect(`/account/orders/${orderId}?review=${code}&item=${productId}#review-${productId}`);
  const checked = checkReviewInput(rating, body);
  if (!checked.ok) back(checked.code);
  const res = await getRepo().submitReview({ memberId: member.id, orderId, productId, rating: Number(rating), body });
  revalidatePath('/', 'layout');
  back(res.ok ? (res.created ? 'ok' : 'updated') : res.code);
}

const moderateSchema = z.object({
  id: z.string().uuid(),
  hidden: z.enum(['on']).optional(),
  reason: z.string().max(HIDE_REASON_MAX_LENGTH * 2).default(''),
  reply: z.string().max(REPLY_MAX_LENGTH * 2).default(''),
});

/** 21.8: admins hide or show a review and reply to it. */
export async function moderateReview(formData: FormData): Promise<void> {
  const admin = await requireRole(['admin'], '/admin/reviews');
  const parsed = moderateSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect('/admin/reviews?error=' + encodeURIComponent('資料格式錯誤'));
  const v = parsed.data;
  const res = await getRepo().moderateReview({ id: v.id, hidden: v.hidden === 'on', reason: v.reason, reply: v.reply, staffId: admin.id });
  revalidatePath('/', 'layout');
  redirect(res.ok ? `/admin/reviews?saved=1#r-${v.id}` : `/admin/reviews?error=${encodeURIComponent(res.message)}`);
}
