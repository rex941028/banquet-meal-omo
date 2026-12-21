'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';

/** 22.3: staff mark a handed-off or unanswered conversation as followed up. */
export async function markChatFollowedUp(formData: FormData): Promise<void> {
  const staff = await requireRole(['admin'], '/admin/chat');
  const parsed = z.object({ turnId: z.uuid() }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  await getRepo().markChatFollowedUp(parsed.data.turnId, staff.id);
  revalidatePath('/admin/chat');
}
