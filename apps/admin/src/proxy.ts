import { refreshTokens } from '@mm/bff';
import { NextResponse, type NextRequest } from 'next/server';
import { serverEnv } from './lib/server-env';
import { COOKIES, clearSession, secondsUntilExpiry, writeSession } from './lib/session';

const PUBLIC_PATHS = ['/login', '/accept-invite', '/session-ended'];
/** Refresh a little before expiry so a page never renders with a token about to lapse. */
const REFRESH_WITHIN_SECONDS = 60;

/**
 * Strict admin CSP with a per-request nonce (docs/PLAN.md §10.6): no third-party scripts at all.
 * Next.js reads the nonce from the request's CSP header and applies it to its own scripts.
 */
/**
 * Where product photos are uploaded to and shown from (Supabase Storage, or the API locally), from
 * MEDIA_ORIGINS. Only well-formed origins are used, so the setting can't add other CSP directives.
 */
function mediaOrigins(): string[] {
  return (process.env.MEDIA_ORIGINS ?? '')
    .split(/[\s,]+/)
    .filter(Boolean)
    .flatMap((value) => {
      try {
        const { origin, protocol } = new URL(value);
        return protocol === 'https:' || protocol === 'http:' ? [origin] : [];
      } catch {
        return [];
      }
    });
}

function contentSecurityPolicy(nonce: string): string {
  const isDev = process.env.NODE_ENV !== 'production';
  const media = mediaOrigins().join(' ');
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    // Scripts are nonce-only. Styles allow inline: Radix sets style attributes and the toast library
    // injects a <style> tag at runtime, neither of which can carry a nonce; CSS cannot execute script.
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: https://*.supabase.co ${media}`.trim(),
    "font-src 'self'",
    `connect-src 'self'${isDev ? ' ws:' : ''} ${media}`.trim(),
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    ...(isDev ? [] : ['upgrade-insecure-requests']),
  ].join('; ');
}

/**
 * Runs before every admin page: per-request CSP nonce, sign-in gate and silent token refresh.
 * The gate is UX — the API independently refuses every request without a valid session.
 */
export async function proxy(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const csp = contentSecurityPolicy(nonce);
  const { pathname, search } = request.nextUrl;
  const isPublic = PUBLIC_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('content-security-policy', csp);

  const refreshToken = request.cookies.get(COOKIES.refresh)?.value;
  const accessToken = request.cookies.get(COOKIES.access)?.value;

  const toLogin = (reason?: string) => {
    const url = new URL('/login', request.url);
    if (pathname !== '/') url.searchParams.set('next', `${pathname}${search}`);
    if (reason) url.searchParams.set(reason, '1');
    const response = NextResponse.redirect(url);
    clearSession(response.cookies);
    response.headers.set('content-security-policy', csp);
    return response;
  };

  if (!isPublic) {
    if (!refreshToken) return toLogin();
    if (secondsUntilExpiry(accessToken) < REFRESH_WITHIN_SECONDS) {
      const env = serverEnv();
      const refreshed = await refreshTokens(
        { apiUrl: env.API_URL, bffKey: env.BFF_KEY_ADMIN },
        '/v1/admin/auth/refresh',
        refreshToken,
        request.headers,
      );
      if (!refreshed) return toLogin('expired');
      // Let this request's server components see the new access token, and store it for the next.
      request.cookies.set(COOKIES.access, refreshed.accessToken);
      if (refreshed.refreshToken) request.cookies.set(COOKIES.refresh, refreshed.refreshToken);
      requestHeaders.set('cookie', request.cookies.toString());
      const response = NextResponse.next({ request: { headers: requestHeaders } });
      writeSession(response.cookies, refreshed);
      response.headers.set('content-security-policy', csp);
      return response;
    }
  }

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('content-security-policy', csp);
  return response;
}

export const config = {
  matcher: [{ source: '/((?!_next/static|_next/image|favicon.ico|icon.svg).*)' }],
};
