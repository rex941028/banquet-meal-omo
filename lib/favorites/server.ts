import 'server-only';
import { getRepo } from '@/lib/data';
import { getSession } from '@/lib/auth/session';

/** Ids of the products the signed-in member saved (3.2); empty for a guest. */
export async function favoriteIdsForSession(): Promise<ReadonlySet<string>> {
  const member = await getSession();
  if (!member) return new Set();
  const items = await getRepo().listFavorites(member.id);
  return new Set(items.map((f) => f.product.id));
}
