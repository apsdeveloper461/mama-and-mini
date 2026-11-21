import type { SessionTokens } from '@mm/contracts';

/**
 * Admin session cookies (docs/PLAN.md §10.3): `__Host-` (Secure, Path=/, host-only), httpOnly and
 * SameSite=Strict. Tokens never reach browser JavaScript; this app's server calls the API with them.
 */
export const COOKIES = {
  access: '__Host-mma_at',
  refresh: '__Host-mma_rt',
  challenge: '__Host-mma_ch',
} as const;

export const COOKIE_BASE = { httpOnly: true, secure: true, sameSite: 'strict', path: '/' } as const;

type CookieWriter = {
  set(
    name: string,
    value: string,
    options: typeof COOKIE_BASE & { expires?: Date; maxAge?: number },
  ): unknown;
};

export function writeSession(
  store: CookieWriter,
  tokens: Pick<SessionTokens, 'accessToken' | 'accessTokenExpiresAt'> & {
    refreshToken: string | null;
    refreshTokenExpiresAt: string | null;
  },
): void {
  store.set(COOKIES.access, tokens.accessToken, {
    ...COOKIE_BASE,
    expires: new Date(tokens.accessTokenExpiresAt),
  });
  if (tokens.refreshToken && tokens.refreshTokenExpiresAt) {
    store.set(COOKIES.refresh, tokens.refreshToken, {
      ...COOKIE_BASE,
      expires: new Date(tokens.refreshTokenExpiresAt),
    });
  }
}

/** `__Host-` cookies are only removed when the expiring Set-Cookie also carries Secure and Path=/. */
export function expireCookie(store: CookieWriter, name: string): void {
  store.set(name, '', { ...COOKIE_BASE, maxAge: 0, expires: new Date(0) });
}

export function clearSession(store: CookieWriter): void {
  expireCookie(store, COOKIES.access);
  expireCookie(store, COOKIES.refresh);
  expireCookie(store, COOKIES.challenge);
}

/** Reads a JWT's `exp` without verifying it — only to decide when to refresh; the API verifies. */
export function secondsUntilExpiry(token: string | undefined): number {
  if (!token) return 0;
  try {
    const payload = JSON.parse(
      Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'),
    ) as { exp?: number };
    return typeof payload.exp === 'number' ? payload.exp - Math.floor(Date.now() / 1000) : 0;
  } catch {
    return 0;
  }
}
