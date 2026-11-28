import type { RefreshResponse } from '@mm/contracts';

export interface CookieOptions {
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'strict' | 'lax';
  path: string;
  expires?: Date;
  maxAge?: number;
}

/** Anything with Next.js' cookie `set` shape: `await cookies()`, `response.cookies`. */
export interface CookieWriter {
  set(name: string, value: string, options: CookieOptions): unknown;
}

export interface SessionCookieNames {
  access: string;
  refresh: string;
  /** Other cookies that belong to the session and are cleared with it. */
  extra?: readonly string[];
}

/** Sign-in and refresh responses both fit: refresh may omit a new refresh token (grace window). */
type Tokens = RefreshResponse;

/**
 * Session cookies (docs/PLAN.md §10.3): `__Host-` names (Secure, Path=/, host-only) and httpOnly,
 * so tokens never reach browser JavaScript; the app's server calls the API with them.
 */
export function sessionCookies(names: SessionCookieNames, sameSite: 'strict' | 'lax') {
  const options = { httpOnly: true, secure: true, sameSite, path: '/' } as const;

  /** `__Host-` cookies are only removed when the expiring Set-Cookie also carries Secure and Path=/. */
  const expire = (store: CookieWriter, name: string) =>
    store.set(name, '', { ...options, maxAge: 0, expires: new Date(0) });

  return {
    names,
    options,
    expire,
    write(store: CookieWriter, tokens: Tokens): void {
      store.set(names.access, tokens.accessToken, {
        ...options,
        expires: new Date(tokens.accessTokenExpiresAt),
      });
      if (tokens.refreshToken && tokens.refreshTokenExpiresAt) {
        store.set(names.refresh, tokens.refreshToken, {
          ...options,
          expires: new Date(tokens.refreshTokenExpiresAt),
        });
      }
    },
    clear(store: CookieWriter): void {
      for (const name of [names.access, names.refresh, ...(names.extra ?? [])]) {
        expire(store, name);
      }
    },
  };
}

/** Reads a JWT's `exp` without verifying it — only to decide when to refresh; the API verifies. */
export function secondsUntilExpiry(token: string | undefined): number {
  if (!token) return 0;
  try {
    const part = (token.split('.')[1] ?? '').replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(part)) as { exp?: number };
    return typeof payload.exp === 'number' ? payload.exp - Math.floor(Date.now() / 1000) : 0;
  } catch {
    return 0;
  }
}

/** Only same-app paths are allowed after sign-in (no open redirects). */
export function safeNextPath(value: unknown, fallback = '/'): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.length > 2_000) return fallback;
  // Browsers drop tabs and newlines and read "\" as "/", so "/\t/evil.example" would become
  // "//evil.example". Refuse any control character or backslash, then let the URL parser confirm
  // the result stays on this site.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return fallback;
  const base = 'https://same.invalid';
  let url: URL;
  try {
    url = new URL(value, base);
  } catch {
    return fallback;
  }
  if (url.origin !== base) return fallback;
  return `${url.pathname}${url.search}${url.hash}`;
}
