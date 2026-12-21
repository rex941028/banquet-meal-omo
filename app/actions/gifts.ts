'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import type { GiftRequestResult } from '@/types/contracts';
import { getRepo } from '@/lib/data';
import { getSession, requireRole } from '@/lib/auth/session';

export type GiftFormState = GiftRequestResult | null;

const schema = z.object({
  requestKey: z.string().min(8).max(64),
  productSlug: z.string().min(1),
  qty: z.string().max(10),
  wantedOn: z.string().max(10),
  contactName: z.string().max(40),
  contactPhone: z.string().max(10),
  note: z.string().max(300).default(''),
});

/**
 * US-07.2 / US-07.3: send a gift box request. Everything is checked again by
 * the database; the request key makes a double submit return the same request.
 */
export async function submitGiftRequest(_prev: GiftFormState, formData: FormData): Promise<GiftFormState> {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, code: 'INVALID', message: '資料格式錯誤，請重新整理頁面後再送出' };
  const member = await getSession();
  const res = await getRepo().submitGiftRequest({ ...parsed.data, contactPhone: parsed.data.contactPhone.trim(), memberId: member?.id ?? null });
  if (res.ok) revalidatePath('/admin/gifts');
  return res;
}

const statusSchema = z.object({ number: z.string().min(1).max(20), status: z.enum(['confirmed', 'declined']) });

/** Staff confirm or decline a pending request after talking to the couple. */
export async function setGiftRequestStatus(formData: FormData): Promise<void> {
  const staff = await requireRole(['staff', 'admin'], '/admin/gifts');
  const parsed = statusSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect('/admin/gifts');
  await getRepo().setGiftRequestStatus(parsed.data.number, parsed.data.status, staff.id);
  revalidatePath('/admin/gifts');
  redirect('/admin/gifts');
}
