'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getRepo } from '@/lib/data';
import { getSession } from '@/lib/auth/session';
import { rememberPendingRestock } from '@/lib/restock/pending';

const slugSchema = z.string().regex(/^[a-z0-9-]+$/);
const idSchema = z.string().regex(/^[0-9a-f-]{1,64}$/i);

/**
 * US-12.3 (#85): ask (or stop asking) to be told when a sold-out dish is back.
 * A guest is sent to log in; the sign-in registers the request and returns to the dish.
 */
export async function toggleRestockRequest(formData: FormData): Promise<void> {
  const slug = slugSchema.safeParse(formData.get('slug'));
  const productId = idSchema.safeParse(formData.get('product'));
  if (!slug.success || !productId.success) redirect('/products');
  const back = `/products/${slug.data}`;
  const on = formData.get('on') === '1';
  const member = await getSession();
  if (!member) {
    if (on) await rememberPendingRestock(productId.data);
    redirect(`/login?next=${encodeURIComponent(back)}`);
  }
  await getRepo().setRestockRequest(member.id, productId.data, on);
  revalidatePath(back);
}
