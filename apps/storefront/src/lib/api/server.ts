import 'server-only';
import { ApiError, callApi, type BffTarget } from '@mm/bff';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { serverEnv } from '../server-env';
import { SESSION_COOKIES } from '../session/cookies';

export { ApiError };

function target(): BffTarget {
  const env = serverEnv();
  return { apiUrl: env.API_URL, bffKey: env.BFF_KEY_STOREFRONT };
}

/**
 * Per-visitor call from this BFF to the API (docs/PLAN.md D5): forwards the customer's IP and user
 * agent, sends the access token from the httpOnly cookie when there is one, and is never cached.
 */
export async function storeApi<T>(
  path: string,
  init: {
    method?: string;
    body?: unknown;
    auth?: boolean;
    /** Use this access token instead of the cookie (right after a refresh or sign-in). */
    accessToken?: string;
    headers?: Record<string, string>;
  } = {},
): Promise<T> {
  // Reading the request first also marks the page as dynamic, so builds never prerender it.
  const incoming = await headers();
  const accessToken =
    init.auth === false
      ? undefined
      : (init.accessToken ?? (await cookies()).get(SESSION_COOKIES.access)?.value);
  return callApi<T>(target(), path, {
    method: init.method,
    body: init.body,
    accessToken,
    incoming,
    cache: 'no-store',
    headers: init.headers,
  });
}

/** For signed-in pages: an ended session sends the customer back to sign in. */
export async function storeApiOrSignIn<T>(path: string): Promise<T> {
  try {
    return await storeApi<T>(path);
  } catch (error) {
    if (error instanceof ApiError && error.problem.status === 401) {
      redirect('/account/session-ended');
    }
    throw error;
  }
}

/**
 * Cacheable public reads (catalog, home content): no per-visitor headers, so Next.js can cache the
 * result and revalidate it by tag when the admin publishes changes.
 */
export function publicApiFetch<T>(
  path: string,
  cache: { revalidate?: number; tags?: string[] } = { revalidate: 300 },
): Promise<T> {
  return callApi<T>(target(), path, { next: cache });
}

/** A 404 from the API means "no such page" to the caller; anything else is a real error. */
export async function nullIfNotFound<T>(load: () => Promise<T>): Promise<T | null> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof ApiError && error.problem.status === 404) return null;
    throw error;
  }
}
