'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';

const back = (q: string) => redirect(`/admin/promotions?${q}`);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '請選擇日期');

const schema = z
  .object({
    title: z.string().trim().min(1, '請填寫活動名稱').max(60),
    kind: z.enum(['spend_off', 'qty_off', 'spend_gift']),
    threshold: z.coerce.number().int('門檻請填整數').positive('門檻要大於 0'),
    value: z.coerce.number().int('折扣請填整數').min(0).default(0),
    giftSlug: z.string().optional(),
    giftQty: z.coerce.number().int().min(1).max(10).default(1),
    category: z.string().trim().max(10).optional(),
    startsOn: date,
    endsOn: date,
  })
  .refine((v) => v.kind === 'spend_gift' || v.value > 0, { message: '折扣要大於 0', path: ['value'] })
  .refine((v) => v.kind !== 'spend_gift' || Boolean(v.giftSlug), { message: '請選擇贈品', path: ['giftSlug'] });

/** 6.3: an admin creates an automatic promotion. Redirects with ?saved=1 or ?error=message. */
export async function savePromotion(formData: FormData): Promise<void> {
  const admin = await requireRole(['admin'], '/admin/promotions');
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) back(`error=${encodeURIComponent(parsed.error.issues[0]?.message ?? '資料格式錯誤')}`);
  const v = parsed.data!;
  // Taipei days: from the start of the first day to the end of the last.
  const startsAt = new Date(`${v.startsOn}T00:00:00+08:00`).toISOString();
  const endsAt = new Date(`${v.endsOn}T23:59:59+08:00`).toISOString();
  if (endsAt <= startsAt) back(`error=${encodeURIComponent('結束日要在開始日之後')}`);
  const res = await getRepo().savePromotion({
    title: v.title,
    kind: v.kind,
    threshold: v.threshold,
    value: v.kind === 'spend_gift' ? 0 : v.value,
    giftSlug: v.kind === 'spend_gift' ? (v.giftSlug ?? null) : null,
    giftQty: v.giftQty,
    category: v.category || null,
    startsAt,
    endsAt,
    staffId: admin.id,
  });
  revalidatePath('/', 'layout');
  back(res.ok ? 'saved=1' : `error=${encodeURIComponent(res.message)}`);
}

/** 6.3: pause or resume a promotion. */
export async function togglePromotion(formData: FormData): Promise<void> {
  const admin = await requireRole(['admin'], '/admin/promotions');
  const id = String(formData.get('id') ?? '');
  const active = formData.get('active') === 'true';
  const res = await getRepo().setPromotionActive(id, active, admin.id);
  revalidatePath('/', 'layout');
  back(res.ok ? 'saved=1' : `error=${encodeURIComponent(res.message)}`);
}
