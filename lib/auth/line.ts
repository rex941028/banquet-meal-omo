import 'server-only';
import { randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { dataMode, siteUrl } from '@/lib/env';
import { getRepo } from '@/lib/data';
import { DEMO_SESSION_COOKIE } from '@/lib/auth/session';
import { createServerSupabase, createServiceSupabase } from '@/lib/data/supabase/server';
import { LINE_PENDING_SECONDS, LINE_TOKEN_URL, LINE_VERIFY_URL, readPendingLine, signPendingLine } from '@/lib/auth/line-rules';

/**
 * LINE Login (spec 1.5, #93). The channel ID and secret come from the LINE Developers console
 * (LINE Login channel, callback URL `${NEXT_PUBLIC_SITE_URL}/auth/line/callback`) and live only
 * in the environment. Demo mode uses a simulated consent page instead, so no keys are needed.
 */
export const LINE_STATE_COOKIE = 'line_state';
export const LINE_PENDING_COOKIE = 'line_pending';

/** The channel keys, or null when LINE Login cannot run (signing in also needs the service role key). */
export function lineConfig(): { channelId: string; secret: string } | null {
  const channelId = process.env.LINE_CHANNEL_ID;
  const secret = process.env.LINE_CHANNEL_SECRET;
  return channelId && secret && process.env.SUPABASE_SERVICE_ROLE_KEY ? { channelId, secret } : null;
}

/** LINE Login is offered in demo mode, or once the keys are set. */
export const lineLoginAvailable = (): boolean => dataMode() === 'memory' || lineConfig() !== null;

export const lineRedirectUri = (): string => `${siteUrl()}/auth/line/callback`;

/** Signs the pending LINE identity; demo mode has no channel secret, so it uses a fixed demo key. */
const pendingSecret = (): string => lineConfig()?.secret ?? (dataMode() === 'memory' ? 'demo-line-login' : '');

export const randomToken = (): string => randomBytes(24).toString('base64url');

/** Exchanges the authorization code for the LINE user ID, checking the ID token with LINE. */
export async function lineUserIdFromCode(code: string, nonce: string): Promise<string | null> {
  if (dataMode() === 'memory') {
    // The simulated consent page sends `demo:<LINE user ID>`; never accepted with real keys.
    return code.startsWith('demo:') && code.length > 5 && code.length <= 70 ? code.slice(5) : null;
  }
  const cfg = lineConfig();
  if (!cfg) return null;
  const token = await fetch(LINE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: lineRedirectUri(), client_id: cfg.channelId, client_secret: cfg.secret }),
  });
  if (!token.ok) return null;
  const { id_token: idToken } = (await token.json()) as { id_token?: string };
  if (!idToken) return null;
  const verify = await fetch(LINE_VERIFY_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ id_token: idToken, client_id: cfg.channelId, nonce }),
  });
  if (!verify.ok) return null;
  const claims = (await verify.json()) as { sub?: string };
  return typeof claims.sub === 'string' && claims.sub ? claims.sub : null;
}

/**
 * AC-1: start a session for a member that LINE identified. Phone members have no email, so the
 * service role gives the auth user a placeholder address that is never mailed, makes a one-time
 * magic-link token for it, and the server exchanges the token for the session cookies.
 */
export async function signInMember(memberId: string): Promise<boolean> {
  if (dataMode() === 'memory') {
    (await cookies()).set(DEMO_SESSION_COOKIE, memberId, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 7 });
    return true;
  }
  const admin = createServiceSupabase();
  const { data: found, error: getError } = await admin.auth.admin.getUserById(memberId);
  if (getError || !found.user) return false;
  let email = found.user.email;
  if (!email) {
    email = `line-${memberId}@members.invalid`;
    const { error } = await admin.auth.admin.updateUserById(memberId, { email, email_confirm: true });
    // Without the address, a magic link would create a second user, so stop here.
    if (error) return false;
  }
  const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: 'magiclink', email });
  if (linkError || link.user?.id !== memberId) return false;
  const sb = await createServerSupabase();
  const { error } = await sb.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: 'magiclink' });
  return !error;
}

export async function rememberPendingLine(lineUserId: string): Promise<void> {
  (await cookies()).set(LINE_PENDING_COOKIE, signPendingLine(lineUserId, pendingSecret()), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: LINE_PENDING_SECONDS,
  });
}

/** True while a LINE identity is waiting for the phone check (shown on the login page). */
export async function hasPendingLine(): Promise<boolean> {
  return readPendingLine((await cookies()).get(LINE_PENDING_COOKIE)?.value, pendingSecret()) !== null;
}

/** AC-2: called right after a successful phone check; binds the waiting LINE identity to that member. */
export async function bindPendingLine(memberId: string): Promise<'bound' | 'taken' | null> {
  const jar = await cookies();
  const lineUserId = readPendingLine(jar.get(LINE_PENDING_COOKIE)?.value, pendingSecret());
  if (!jar.get(LINE_PENDING_COOKIE)) return null;
  jar.delete(LINE_PENDING_COOKIE);
  if (!lineUserId) return null;
  const res = await getRepo().bindLine(memberId, lineUserId);
  return res.ok ? 'bound' : 'taken';
}
