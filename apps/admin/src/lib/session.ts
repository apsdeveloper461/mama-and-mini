import { secondsUntilExpiry, sessionCookies } from '@mm/bff';

/**
 * Admin session cookies (docs/PLAN.md §10.3): `__Host-`, httpOnly and SameSite=Strict. Tokens never
 * reach browser JavaScript; this app's server calls the API with them.
 */
export const COOKIES = {
  access: '__Host-mma_at',
  refresh: '__Host-mma_rt',
  challenge: '__Host-mma_ch',
} as const;

const session = sessionCookies(
  { access: COOKIES.access, refresh: COOKIES.refresh, extra: [COOKIES.challenge] },
  'strict',
);

export const COOKIE_BASE = session.options;
export const writeSession = session.write;
export const clearSession = session.clear;
export const expireCookie = session.expire;
export { secondsUntilExpiry };
