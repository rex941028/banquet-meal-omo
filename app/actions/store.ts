'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { resolveStoreLocationId } from '@/lib/locations/resolve';

/** Accepts the 6-digit code typed by staff or read by a barcode scanner (which types it too). */
const tokenSchema = z.string().trim().regex(/^\d{6}$/);

export async function lookupPickup(formData: FormData): Promise<void> {
  await requireRole(['staff', 'admin'], '/store');
  const token = tokenSchema.safeParse(formData.get('code'));
  redirect(token.success ? `/store?code=${token.data}` : '/store?invalid=1');
}

export async function confirmPickup(formData: FormData): Promise<void> {
  const staff = await requireRole(['staff', 'admin'], '/store');
  const token = tokenSchema.safeParse(formData.get('code'));
  if (!token.success) redirect('/store?invalid=1');
  const res = await getRepo().redeemPickup(token.data, resolveStoreLocationId(), staff.id);
  revalidatePath('/store');
  redirect(`/store?code=${token.data}&result=${res.status === 'ok' ? 'redeemed' : res.status}`);
}
