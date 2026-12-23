import { NextResponse, type NextRequest } from 'next/server';

/**
 * Passes the request path to the back-office layout, which uses it to keep report viewers
 * (補充 US-14.4) inside /admin/analytics. Access itself is still checked on the server.
 */
export function middleware(request: NextRequest) {
  const forwarded = new Headers(request.headers);
  forwarded.set('x-pathname', request.nextUrl.pathname);
  return NextResponse.next({ request: { headers: forwarded } });
}

export const config = { matcher: ['/admin/:path*'] };
