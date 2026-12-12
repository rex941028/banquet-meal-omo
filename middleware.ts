import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { EVENT_COOKIE, EVENT_COOKIE_MAX_AGE } from '@/lib/events/rules';

function applyEventCookie(res: NextResponse, eventId: string | null): void {
  if (!eventId) return;
  res.cookies.set(EVENT_COOKIE, eventId, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: EVENT_COOKIE_MAX_AGE,
  });
}

/**
 * 1. Domain rule 7: a session that enters through a banquet QR landing page
 *    (/e/[eventId]) keeps the event id so the order records channel = 'qr'.
 * 2. Supabase SSR: refresh the auth session cookie on page navigations so
 *    Server Components never lose an expired access token.
 */
export async function middleware(req: NextRequest) {
  const match = req.nextUrl.pathname.match(/^\/e\/([a-z0-9-]{1,64})\/?$/);
  const eventId = match?.[1] ?? null;

  let res = NextResponse.next({ request: req });
  applyEventCookie(res, eventId);

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (process.env.DATA_MODE === 'demo' || !supabaseUrl || !supabaseAnonKey) {
    return res;
  }

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (cookiesToSet) => {
        for (const { name, value } of cookiesToSet) req.cookies.set(name, value);
        res = NextResponse.next({ request: req });
        applyEventCookie(res, eventId);
        for (const { name, value, options } of cookiesToSet) {
          res.cookies.set(name, value, options);
        }
      },
    },
  });

  await supabase.auth.getUser();
  return res;
}

export const config = {
  matcher: ['/((?!api/|_next/|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|css|js|map)$).*)'],
};
