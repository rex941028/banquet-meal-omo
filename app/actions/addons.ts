'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';

const schema = z.object({
  slug: z.string().min(1, '請選擇商品'),
  addonPrice: z.coerce.number().int('加購價請填整數').positive('加購價要大於 0'),
  maxQty: z.coerce.number().int().min(1, '每單上限要是 1 到 10').max(10, '每單上限要是 1 到 10'),
  active: z.enum(['true', 'false']).default('true'),
});

/** US-12.2: an admin sets, changes or pauses a checkout add-on offer. */
export async function saveAddonOffer(formData: FormData): Promise<void> {
  const admin = await requireRole(['admin'], '/admin/bundles');
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect(`/admin/bundles?error=${encodeURIComponent(parsed.error.issues[0]?.message ?? '資料格式錯誤')}`);
  const v = parsed.data;
  const res = await getRepo().saveAddonOffer({ slug: v.slug, addonPrice: v.addonPrice, maxQty: v.maxQty, isActive: v.active === 'true', staffId: admin.id });
  revalidatePath('/', 'layout');
  redirect(res.ok ? '/admin/bundles?saved=1' : `/admin/bundles?error=${encodeURIComponent(res.message)}`);
}
