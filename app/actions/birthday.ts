'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';

const schema = z.object({ month: z.coerce.number().int(), day: z.coerce.number().int() });

/** US-04.5 (#91): the member enters or changes their birthday once. */
export async function saveBirthday(formData: FormData): Promise<void> {
  const member = await requireRole(['customer', 'staff', 'admin'], '/account');
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect(`/account?birthday=${encodeURIComponent('請選擇正確的月份與日期')}#birthday`);
  const res = await getRepo().setBirthday(member.id, parsed.data.month, parsed.data.day);
  revalidatePath('/account');
  if (!res.ok) redirect(`/account?birthday=${encodeURIComponent(res.message)}#birthday`);
  redirect(`/account?birthday=${res.gifted ? 'gift' : 'saved'}#birthday`);
}
