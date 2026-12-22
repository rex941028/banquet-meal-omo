'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getRepo } from '@/lib/data';
import { getSession } from '@/lib/auth/session';
import { safeBack } from '@/lib/favorites/rules';
import { rememberPendingFavorite } from '@/lib/favorites/pending';

const slugSchema = z.string().regex(/^[a-z0-9-]+$/);
const idSchema = z.string().regex(/^[0-9a-f-]{1,64}$/i);

/**
 * 3.2 (#86): save or remove a product. A guest is sent to log in (1.2); the sign-in
 * saves the product and the login page returns to where the guest was.
 */
export async function toggleFavorite(formData: FormData): Promise<void> {
  const slug = slugSchema.safeParse(formData.get('slug'));
  const productId = idSchema.safeParse(formData.get('product'));
  const back = safeBack(formData.get('back')?.toString());
  if (!slug.success || !productId.success) redirect(back);
  const member = await getSession();
  if (!member) {
    if (formData.get('on') === '1') await rememberPendingFavorite(productId.data);
    redirect(`/login?next=${encodeURIComponent(back)}`);
  }
  // By id, not slug: a product taken off sale is hidden from members but can still be removed.
  await getRepo().setFavorite(member.id, productId.data, formData.get('on') === '1');
  revalidatePath(back);
  revalidatePath('/account/favorites');
}
