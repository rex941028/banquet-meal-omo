// LINE Login (spec 1.5, #93): the parts that need no request or cookie, so they can be unit tested.
// The flow itself is in app/auth/line/*; binding is bind_member_line in
// supabase/migrations/20261219280000_line_login.sql and memoryRepo.bindLine.
import { createHmac, timingSafeEqual } from 'node:crypto';

export { LINE_FAILURE_TEXT, isLineFailure, lineFailureFor, type LineFailure } from '@/lib/auth/line-text';

export const LINE_AUTHORIZE_URL = 'https://access.line.me/oauth2/v2.1/authorize';
export const LINE_TOKEN_URL = 'https://api.line.me/oauth2/v2.1/token';
export const LINE_VERIFY_URL = 'https://api.line.me/oauth2/v2.1/verify';

/** A pending (not yet bound) LINE identity waits this long for the phone check. */
export const LINE_PENDING_SECONDS = 10 * 60;

export function lineAuthorizeUrl(opts: { channelId: string; redirectUri: string; state: string; nonce: string }): string {
  const q = new URLSearchParams({
    response_type: 'code',
    client_id: opts.channelId,
    redirect_uri: opts.redirectUri,
    state: opts.state,
    scope: 'openid profile',
    nonce: opts.nonce,
  });
  return `${LINE_AUTHORIZE_URL}?${q.toString()}`;
}

/** Only same-site relative paths are allowed as a destination. */
export function safeNext(next: string | null | undefined): string {
  return next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : '/account';
}

const sign = (payload: string, secret: string) => createHmac('sha256', secret).update(payload).digest('base64url');

/** A LINE identity waiting for the phone check, signed so the browser cannot swap in another LINE ID. */
export function signPendingLine(lineUserId: string, secret: string, now = Date.now()): string {
  const payload = `${lineUserId}.${Math.floor(now / 1000) + LINE_PENDING_SECONDS}`;
  return `${payload}.${sign(payload, secret)}`;
}

export function readPendingLine(value: string | undefined, secret: string, now = Date.now()): string | null {
  if (!value) return null;
  const at = value.lastIndexOf('.');
  if (at < 0) return null;
  const payload = value.slice(0, at);
  const given = Buffer.from(value.slice(at + 1));
  const want = Buffer.from(sign(payload, secret));
  if (given.length !== want.length || !timingSafeEqual(given, want)) return null;
  const dot = payload.lastIndexOf('.');
  const expires = Number(payload.slice(dot + 1));
  if (!Number.isInteger(expires) || expires * 1000 < now) return null;
  return payload.slice(0, dot) || null;
}
