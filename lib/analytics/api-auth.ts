import { timingSafeEqual } from 'node:crypto';

/** Bearer check for the read-only analytics API; no token configured means the API is closed. */
export function apiAuthorized(header: string | null, token: string | undefined): boolean {
  if (!token || !header?.startsWith('Bearer ')) return false;
  const a = Buffer.from(header.slice(7));
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}
