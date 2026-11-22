import { refreshTokens } from '@mm/bff';
import { NextResponse, type NextRequest } from 'next/server';
import { serverEnv } from './lib/server-env';
import { SESSION_COOKIES, customerSession, secondsUntilExpiry } from './lib/session/cookies';

/** Account pages anyone can open. Everything else under /account needs a session. */
const OPEN_PATHS = [
  '/account/login',
  '/account/register',
  '/account/forgot-password',
  '/account/reset-password',
  '/account/verify-email',
  '/account/session-ended',
];
/** Signed-in customers skip these and land on their account. */
const SIGNED_OUT_ONLY = ['/account/login', '/account/register'];
/** Guests are welcome; a signed-in customer's session is kept fresh so their own cart shows. */
const SIGN_IN_OPTIONAL = ['/cart', '/checkout'];
/** Refresh a little before expiry so a page never renders with a token about to lapse. */
const REFRESH_WITHIN_SECONDS = 60;

const matches = (pathname: string, paths: string[]) =>
  paths.some((path) => pathname === path || pathname.startsWith(`${path}/`));

/**
 * Runs only for /account, /cart and /checkout (catalog pages stay static and cacheable): the
 * account sign-in gate and silent token refresh. The gate is UX — the API independently refuses
 * every request without a valid session.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const refreshToken = request.cookies.get(SESSION_COOKIES.refresh)?.value;
  const accessToken = request.cookies.get(SESSION_COOKIES.access)?.value;

  if (matches(pathname, OPEN_PATHS)) {
    if (refreshToken && matches(pathname, SIGNED_OUT_ONLY)) {
      return NextResponse.redirect(new URL('/account', request.url));
    }
    return NextResponse.next();
  }

  if (matches(pathname, SIGN_IN_OPTIONAL)) {
    if (!refreshToken || secondsUntilExpiry(accessToken) >= REFRESH_WITHIN_SECONDS) {
      return NextResponse.next();
    }
    const response = await refreshed(request, refreshToken);
    if (response) return response;
    // The session ended: carry on as a guest rather than sending them away from their cart.
    const guest = NextResponse.next();
    customerSession.clear(guest.cookies);
    return guest;
  }

  const toLogin = (reason?: string) => {
    const url = new URL('/account/login', request.url);
    if (pathname !== '/account') url.searchParams.set('next', `${pathname}${search}`);
    if (reason) url.searchParams.set(reason, '1');
    const response = NextResponse.redirect(url);
    customerSession.clear(response.cookies);
    return response;
  };

  if (!refreshToken) return toLogin();
  if (secondsUntilExpiry(accessToken) >= REFRESH_WITHIN_SECONDS) return NextResponse.next();
  return (await refreshed(request, refreshToken)) ?? toLogin('expired');
}

/** Rotates the tokens and continues with them; null when the session can't be refreshed. */
async function refreshed(request: NextRequest, refreshToken: string) {
  const env = serverEnv();
  const tokens = await refreshTokens(
    { apiUrl: env.API_URL, bffKey: env.BFF_KEY_STOREFRONT },
    '/v1/store/auth/refresh',
    refreshToken,
    request.headers,
  );
  if (!tokens) return null;

  // Let this request's server components see the new access token, and store it for the next.
  request.cookies.set(SESSION_COOKIES.access, tokens.accessToken);
  if (tokens.refreshToken) request.cookies.set(SESSION_COOKIES.refresh, tokens.refreshToken);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('cookie', request.cookies.toString());
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  customerSession.write(response.cookies, tokens);
  return response;
}

export const config = {
  matcher: ['/account', '/account/:path*', '/cart', '/checkout', '/checkout/:path*'],
};
