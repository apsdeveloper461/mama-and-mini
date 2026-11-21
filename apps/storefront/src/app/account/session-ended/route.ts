import { NextResponse, type NextRequest } from 'next/server';
import { customerSession } from '@/lib/session/cookies';

/** Clears cookies for a session the API no longer accepts, then asks the customer to sign in. */
export function GET(request: NextRequest) {
  const response = NextResponse.redirect(new URL('/account/login?expired=1', request.url));
  customerSession.clear(response.cookies);
  return response;
}
