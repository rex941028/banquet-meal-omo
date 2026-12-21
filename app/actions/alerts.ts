'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';

const schema = z.object({ slug: z.string().min(1), qty: z.coerce.number().int('安全庫存要是整數').min(0).max(9999) });

/** 30.3: an admin sets one product's safety stock at the pickup store. */
export async function setSafetyStock(formData: FormData): Promise<void> {
  const admin = await requireRole(['admin'], '/admin/alerts');
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect(`/admin/alerts?error=${encodeURIComponent(parsed.error.issues[0]?.message ?? '資料格式錯誤')}`);
  const res = await getRepo().setSafetyStock(parsed.data.slug, parsed.data.qty, admin.id);
  revalidatePath('/admin/alerts');
  redirect(res.ok ? '/admin/alerts?saved=1' : `/admin/alerts?error=${encodeURIComponent(res.message)}`);
}
