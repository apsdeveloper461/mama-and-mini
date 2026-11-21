import { secondsUntilExpiry, sessionCookies } from '@mm/bff';

/**
 * Customer session cookies (docs/PLAN.md §10.3). `__Host-` prefix: Secure, Path=/, no Domain, so the
 * cookies are bound to this exact host and can't be set by sibling subdomains. Browsers treat
 * http://localhost as secure, so the same names work in development. SameSite=Lax keeps customers
 * signed in when they arrive from an email or social link.
 */
export const SESSION_COOKIES = {
  access: '__Host-mm_at',
  refresh: '__Host-mm_rt',
  cart: '__Host-mm_cart',
} as const;

export const customerSession = sessionCookies(
  { access: SESSION_COOKIES.access, refresh: SESSION_COOKIES.refresh },
  'lax',
);

export const SESSION_COOKIE_OPTIONS = customerSession.options;
export { secondsUntilExpiry };
