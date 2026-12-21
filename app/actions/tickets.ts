'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';

const schema = z.object({
  title: z.string().max(80),
  description: z.string().max(400).default(''),
  days: z.coerce.number().int().min(1).max(365),
  phone: z.union([z.literal(''), z.string().regex(/^09\d{8}$/)]).default(''),
});

/** 32.1: admins hand a redemption ticket to every customer or one phone; valid from now for N days. */
export async function issueTicket(formData: FormData): Promise<void> {
  const admin = await requireRole(['admin'], '/admin/tickets');
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect(`/admin/tickets?error=${encodeURIComponent('請確認天數是 1～365，手機是 09 開頭的 10 碼')}`);
  const v = parsed.data;
  const endsAt = new Date(Date.now() + v.days * 24 * 60 * 60_000).toISOString();
  const res = await getRepo().issueTicket({ title: v.title, description: v.description, endsAt, phone: v.phone || undefined, staffId: admin.id });
  revalidatePath('/', 'layout');
  redirect(res.ok ? `/admin/tickets?issued=${res.issued}` : `/admin/tickets?error=${encodeURIComponent(res.message)}`);
}
