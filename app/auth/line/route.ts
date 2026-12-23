import { NextResponse, type NextRequest } from 'next/server';
import { cookies } from 'next/headers';
import { dataMode } from '@/lib/env';
import { LINE_STATE_COOKIE, lineConfig, lineRedirectUri, randomToken } from '@/lib/auth/line';
import { lineAuthorizeUrl, safeNext } from '@/lib/auth/line-rules';

/** 1.5 (#93): start LINE Login. The state cookie ties the callback to this browser and keeps `next`. */
export async function GET(request: NextRequest) {
  const next = safeNext(request.nextUrl.searchParams.get('next'));
  const cfg = lineConfig();
  if (dataMode() !== 'memory' && !cfg) {
    return NextResponse.redirect(new URL(`/login?line_error=unavailable&next=${encodeURIComponent(next)}`, request.url));
  }
  const state = randomToken();
  const nonce = randomToken();
  (await cookies()).set(LINE_STATE_COOKIE, JSON.stringify({ state, nonce, next }), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/auth/line',
    maxAge: 60 * 10,
  });
  if (dataMode() === 'memory' || !cfg) return NextResponse.redirect(new URL(`/auth/line/demo?state=${state}`, request.url));
  return NextResponse.redirect(lineAuthorizeUrl({ channelId: cfg.channelId, redirectUri: lineRedirectUri(), state, nonce }));
}
