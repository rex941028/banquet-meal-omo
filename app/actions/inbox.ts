'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { loadInbox } from '@/lib/inbox/load';

/** 補充 US-14.3 (#137) AC-4: opening an item marks it read for this staff member only. */
export async function openInboxItem(formData: FormData): Promise<void> {
  const me = await requireRole(['admin'], '/admin/inbox');
  const key = String(formData.get('key') ?? '');
  const { items } = await loadInbox(me.id);
  const item = items.find((i) => i.key === key);
  if (item) await getRepo().markInboxRead(me.id, [item.key]);
  revalidatePath('/admin', 'layout');
  redirect(item?.href ?? '/admin/inbox');
}

export async function markAllInboxRead(): Promise<void> {
  const me = await requireRole(['admin'], '/admin/inbox');
  const { unread } = await loadInbox(me.id);
  await getRepo().markInboxRead(me.id, unread.map((i) => i.key));
  revalidatePath('/admin', 'layout');
  redirect('/admin/inbox');
}
