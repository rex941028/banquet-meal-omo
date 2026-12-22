import { NextResponse, type NextRequest } from 'next/server';
import { cookies } from 'next/headers';
import { getRepo } from '@/lib/data';
import { dataMode } from '@/lib/env';
import { LINE_STATE_COOKIE, lineUserIdFromCode, rememberPendingLine, signInMember } from '@/lib/auth/line';
import { lineFailureFor, safeNext, type LineFailure } from '@/lib/auth/line-rules';
import { savePendingFavorite } from '@/lib/favorites/pending';
import { savePendingRestock } from '@/lib/restock/pending';

/**
 * 1.5 (#93): LINE sends the customer back here.
 *   AC-1 a bound LINE user signs in and goes straight to `next`;
 *   AC-2 an unbound LINE user is asked to verify a phone number, which binds it to that member;
 *   AC-3 a cancelled or failed authorization signs nobody in and says why.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const jar = await cookies();
  let saved: { state?: string; nonce?: string; next?: string } = {};
  try {
    saved = JSON.parse(jar.get(LINE_STATE_COOKIE)?.value ?? '{}') as typeof saved;
  } catch {
    saved = {};
  }
  jar.delete({ name: LINE_STATE_COOKIE, path: '/auth/line' });
  const next = safeNext(saved.next);
  const to = (path: string) => NextResponse.redirect(new URL(path, request.url));
  const fail = (reason: LineFailure) => to(`/login?line_error=${reason}&next=${encodeURIComponent(next)}`);

  if (!saved.state) return fail('expired');
  if (params.get('state') !== saved.state) return fail('failed');
  if (params.get('error')) return fail(lineFailureFor(params.get('error')));
  // Demo mode's simulated consent page sends the LINE user ID instead of a code.
  const demoUser = dataMode() === 'memory' ? params.get('line_user')?.trim() : null;
  const code = params.get('code') ?? (demoUser ? `demo:${demoUser}` : null);
  if (!code) return fail('failed');

  const lineUserId = await lineUserIdFromCode(code, saved.nonce ?? '').catch(() => null);
  if (!lineUserId) return fail('failed');

  const member = await getRepo().findMemberByLine(lineUserId);
  if (!member) {
    await rememberPendingLine(lineUserId);
    return to(`/login?line=bind&next=${encodeURIComponent(next)}`);
  }
  // 補充 US-14.4: a disabled staff account cannot sign in by LINE either.
  if (member.disabledAt || !(await signInMember(member.id))) return fail('failed');
  await savePendingFavorite(member.id);
  await savePendingRestock(member.id);
  return to(next);
}
