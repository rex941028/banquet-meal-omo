'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';

const retrySchema = z.object({ id: z.string().uuid() });

/** 4.1 AC-2: staff queue a failed or skipped LINE delivery again. Redirects with ?retry=ok | already | ALREADY_SENT | NOT_FOUND. */
export async function retryNotificationDelivery(formData: FormData): Promise<void> {
  const staff = await requireRole(['staff', 'admin'], '/admin/notifications');
  const parsed = retrySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect('/admin/notifications?retry=NOT_FOUND');
  const res = await getRepo().retryNotificationDelivery(parsed.data.id, staff.id);
  revalidatePath('/admin/notifications');
  redirect(`/admin/notifications?retry=${res.ok ? (res.already ? 'already' : 'ok') : res.reason}`);
}
