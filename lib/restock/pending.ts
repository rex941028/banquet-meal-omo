import 'server-only';
import { cookies } from 'next/headers';
import { getRepo } from '@/lib/data';

/**
 * US-12.3 (#85) AC-2: a guest who taps 貨到通知我 is sent to log in. The product waits in
 * this short-lived cookie and the sign-in itself registers the request.
 */
export const PENDING_RESTOCK_COOKIE = 'pending_restock';
const ID = /^[0-9a-f-]{1,64}$/i;

export async function rememberPendingRestock(productId: string): Promise<void> {
  (await cookies()).set(PENDING_RESTOCK_COOKIE, productId, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 60 * 10 });
}

/** Called right after a successful sign-in. Asking twice keeps one request. */
export async function savePendingRestock(memberId: string): Promise<void> {
  const jar = await cookies();
  const productId = jar.get(PENDING_RESTOCK_COOKIE)?.value;
  if (!productId) return;
  jar.delete(PENDING_RESTOCK_COOKIE);
  if (ID.test(productId)) await getRepo().setRestockRequest(memberId, productId, true);
}
