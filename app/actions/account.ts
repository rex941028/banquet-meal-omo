'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getRepo } from '@/lib/data';
import { getSession } from '@/lib/auth/session';

export type AccountFormState = { ok: boolean; message: string } | null;

const displayNameSchema = z
  .string()
  .trim()
  .min(1, '請填寫顯示名稱')
  .max(20, '顯示名稱不可超過 20 字');

export async function updateMemberNameAction(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const member = await getSession();
  if (!member) redirect('/login?next=/account');
  const parsed = displayNameSchema.safeParse(String(formData.get('displayName') ?? ''));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? '名稱格式錯誤' };

  const res = await getRepo().updateMemberName(member.id, parsed.data);
  if (!res.ok) return { ok: false, message: res.message ?? '更新失敗' };
  revalidatePath('/', 'layout');
  return { ok: true, message: '已更新會員顯示名稱' };
}

export async function markNotificationReadAction(formData: FormData): Promise<void> {
  const member = await getSession();
  if (!member) redirect('/login?next=/account');
  const id = String(formData.get('notificationId') ?? '');
  if (!id) return;
  await getRepo().markNotificationRead(member.id, id);
  revalidatePath('/account');
}

export async function markAllNotificationsReadAction(): Promise<void> {
  const member = await getSession();
  if (!member) redirect('/login?next=/account');
  await getRepo().markAllNotificationsRead(member.id);
  revalidatePath('/account');
}
