import 'server-only';
import { problemDetailsSchema, type ProblemDetails } from '@mm/contracts';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { serverEnv } from './server-env';
import { COOKIES } from './session';

export class ApiError extends Error {
  constructor(readonly problem: ProblemDetails) {
    super(problem.detail ?? problem.title);
    this.name = 'ApiError';
  }
}

async function problemFrom(response: Response): Promise<ProblemDetails> {
  const parsed = problemDetailsSchema.safeParse(await response.json().catch(() => null));
  return parsed.success
    ? parsed.data
    : {
        type: 'about:blank',
        title: 'Something went wrong',
        status: response.status,
        code: response.status >= 500 ? 'INTERNAL' : 'CONFLICT',
      };
}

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
  const clientIp =
    incoming.get('x-real-ip') ?? incoming.get('x-forwarded-for')?.split(',')[0]?.trim();

  const response = await fetch(new URL(path, env.API_URL), {
    method: init.method ?? 'GET',
    cache: 'no-store',
    headers: {
      accept: 'application/json',
      'x-mm-bff-key': env.BFF_KEY_ADMIN,
      ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(clientIp ? { 'x-mm-client-ip': clientIp } : {}),
      ...(incoming.get('user-agent') ? { 'user-agent': incoming.get('user-agent')! } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  if (!response.ok) throw new ApiError(await problemFrom(response));
  return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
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
