import 'server-only';
import { ApiError, callApi, callApiRaw, type BffCall } from '@mm/bff';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { serverEnv } from './server-env';
import { COOKIES } from './session';

export { ApiError };

/**
 * Server-to-server call to the API with the admin BFF key, the admin's IP and (when signed in) the
 * access token from the httpOnly cookie. The proxy keeps that token fresh before pages render.
 */
type AdminCall = { method?: string; body?: unknown; auth?: boolean };

async function prepare(init: AdminCall) {
  // Read the request first: it marks the page as dynamic, so `next build` never prerenders a page
  // that calls the API (and never needs runtime secrets).
  const incoming = await headers();
  const token = init.auth === false ? undefined : (await cookies()).get(COOKIES.access)?.value;
  const env = serverEnv();
  const call: BffCall = {
    method: init.method,
    body: init.body,
    accessToken: token,
    incoming,
    cache: 'no-store',
  };
  return { target: { apiUrl: env.API_URL, bffKey: env.BFF_KEY_ADMIN }, call };
}

export async function adminApi<T>(path: string, init: AdminCall = {}): Promise<T> {
  const { target, call } = await prepare(init);
  return callApi<T>(target, path, call);
}

/** The API's raw response, for downloads (e.g. CSV) passed straight through to the browser. */
export async function adminApiRaw(path: string, init: AdminCall = {}): Promise<Response> {
  const { target, call } = await prepare(init);
  return callApiRaw(target, path, call);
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
