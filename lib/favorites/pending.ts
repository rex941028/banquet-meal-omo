import 'server-only';
import { cookies } from 'next/headers';
import { getRepo } from '@/lib/data';

/**
 * 3.2 (#86) AC-2: a guest who taps 收藏 is sent to log in. The product waits in this
 * short-lived cookie and is saved by the sign-in itself, so no page load has a side effect.
 */
export const PENDING_FAVORITE_COOKIE = 'pending_favorite';
const ID = /^[0-9a-f-]{1,64}$/i;

export async function rememberPendingFavorite(productId: string): Promise<void> {
  (await cookies()).set(PENDING_FAVORITE_COOKIE, productId, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 60 * 10 });
}

/** Called right after a successful sign-in. Saving twice is harmless; a product no longer on sale is skipped. */
export async function savePendingFavorite(memberId: string): Promise<void> {
  const jar = await cookies();
  const productId = jar.get(PENDING_FAVORITE_COOKIE)?.value;
  if (!productId) return;
  jar.delete(PENDING_FAVORITE_COOKIE);
  if (ID.test(productId)) await getRepo().setFavorite(memberId, productId, true);
}
