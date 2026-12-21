'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';

const optionalInt = z.preprocess((v) => (v === '' || v === null || v === undefined ? null : Number(v)), z.number().int().positive().nullable());

const issueSchema = z
  .object({
    code: z.string().trim().regex(/^[A-Za-z0-9-]{3,20}$/, '代碼請用 3–20 個英文字母、數字或 -'),
    title: z.string().trim().min(1, '請填寫名稱').max(60),
    kind: z.enum(['amount', 'percent']),
    value: z.coerce.number().int('折扣請填整數').positive('折扣要大於 0'),
    maxDiscount: optionalInt,
    minSubtotal: z.coerce.number().int().min(0).default(0),
    category: z.string().trim().max(10).optional(),
    endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '請選擇到期日'),
    phone: z.union([z.literal(''), z.string().regex(/^09\d{8}$/, '手機號碼格式是 09 開頭 10 碼')]).optional(),
  })
  .refine((v) => v.kind === 'amount' || v.value <= 90, { message: '折扣比例要在 1–90% 之間', path: ['value'] });

/**
 * 21.2: an admin creates a coupon and hands it to every customer, or to one
 * phone number. Redirects to /admin/coupons with ?issued=n or ?error=message.
 */
export async function issueCoupon(formData: FormData): Promise<void> {
  const admin = await requireRole(['admin'], '/admin/coupons');
  const parsed = issueSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect(`/admin/coupons?error=${encodeURIComponent(parsed.error.issues[0]?.message ?? '資料格式錯誤')}`);
  const v = parsed.data;
  // The coupon is valid until the end of the chosen Taipei day.
  const endsAt = new Date(`${v.endsOn}T23:59:59+08:00`);
  if (endsAt <= new Date()) redirect(`/admin/coupons?error=${encodeURIComponent('到期日要在今天以後')}`);
  const res = await getRepo().issueCoupon({
    code: v.code,
    title: v.title,
    kind: v.kind,
    value: v.value,
    maxDiscount: v.kind === 'percent' ? v.maxDiscount : null,
    minSubtotal: v.minSubtotal,
    category: v.category || null,
    endsAt: endsAt.toISOString(),
    phone: v.phone || null,
    staffId: admin.id,
  });
  revalidatePath('/', 'layout');
  redirect(res.ok ? `/admin/coupons?issued=${res.issued}` : `/admin/coupons?error=${encodeURIComponent(res.message)}`);
}
