import 'server-only';
import { ApiError, callApi } from '@mm/bff';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { serverEnv } from './server-env';
import { COOKIES } from './session';

export { ApiError };

/**
 * Server-to-server call to the API with the admin BFF key, the admin's IP and (when signed in) the
 * access token from the httpOnly cookie. The proxy keeps that token fresh before pages render.
 */
export async function adminApi<T>(
  path: string,
  init: { method?: string; body?: unknown; auth?: boolean } = {},
): Promise<T> {
  // Read the request first: it marks the page as dynamic, so `next build` never prerenders a page
  // that calls the API (and never needs runtime secrets).
  const incoming = await headers();
  const token = init.auth === false ? undefined : (await cookies()).get(COOKIES.access)?.value;
  const env = serverEnv();
  return callApi<T>({ apiUrl: env.API_URL, bffKey: env.BFF_KEY_ADMIN }, path, {
    method: init.method,
    body: init.body,
    accessToken: token,
    incoming,
    cache: 'no-store',
  });
}

/** For pages: an expired or revoked session sends the admin back to sign in. */
export async function adminApiOrSignIn<T>(path: string): Promise<T> {
  try {
    return await adminApi<T>(path);
  } catch (error) {
    if (error instanceof ApiError && error.problem.status === 401) redirect('/session-ended');
    throw error;
  }
}
