import { NextResponse, type NextRequest } from 'next/server';
import { clearSession } from '@/lib/session';

/**
 * Pages can't change cookies, so when the API reports a revoked or expired session during render,
 * the page redirects here to drop the stale cookies before showing the sign-in screen.
 */
export function GET(request: NextRequest) {
  const response = NextResponse.redirect(new URL('/login?expired=1', request.url));
  clearSession(response.cookies);
  return response;
}
