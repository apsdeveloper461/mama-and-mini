import 'server-only';

/**
 * Customer session cookies (docs/PLAN.md §10.3). `__Host-` prefix: Secure, Path=/, no Domain, so the
 * cookies are bound to this exact host and can't be set by sibling subdomains. Browsers treat
 * http://localhost as secure, so the same names work in development.
 */
export const SESSION_COOKIES = {
  access: '__Host-mm_at',
  refresh: '__Host-mm_rt',
  cart: '__Host-mm_cart',
} as const;

export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'lax',
  path: '/',
} as const;
