'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';

const schema = z.object({
  lot: z.string().trim().min(1, '請輸入批號').max(60),
  reason: z.string().trim().min(2, '請寫明召回原因（2～200 字）').max(200, '請寫明召回原因（2～200 字）'),
});

/** US-13.2 (#96): an admin recalls one lot number; picked-up members are notified once. */
export async function recallLot(formData: FormData): Promise<void> {
  const admin = await requireRole(['admin'], '/admin/recalls');
  const parsed = schema.safeParse(Object.fromEntries(formData));
  const lot = String(formData.get('lot') ?? '').trim();
  const back = `/admin/recalls?lot=${encodeURIComponent(lot)}`;
  if (!parsed.success) redirect(`${back}&error=${encodeURIComponent(parsed.error.issues[0]?.message ?? '資料格式錯誤')}`);
  const res = await getRepo().recallLot(parsed.data.lot, parsed.data.reason, admin.id);
  revalidatePath('/admin/recalls');
  if (!res.ok) redirect(`${back}&error=${encodeURIComponent(res.message)}`);
  redirect(`${back}&${res.already ? 'already' : 'done'}=1`);
}
