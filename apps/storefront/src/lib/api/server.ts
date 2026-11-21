import 'server-only';
import { problemDetailsSchema, type ProblemDetails } from '@mm/contracts';
import { headers } from 'next/headers';
import { serverEnv } from '../server-env';

/** A problem-details error from the API, carried through to UI code that maps `code` to copy. */
export class ApiError extends Error {
  constructor(readonly problem: ProblemDetails) {
    super(problem.detail ?? problem.title);
    this.name = 'ApiError';
  }
}

async function parseProblem(response: Response): Promise<ProblemDetails> {
  const body: unknown = await response.json().catch(() => null);
  const parsed = problemDetailsSchema.safeParse(body);
  if (parsed.success) return parsed.data;
  return {
    type: 'about:blank',
    title: 'Something went wrong',
    status: response.status,
    code: response.status >= 500 ? 'INTERNAL' : 'CONFLICT',
  };
}

type FetchOptions = Omit<RequestInit, 'headers'> & {
  accessToken?: string;
  next?: { revalidate?: number | false; tags?: string[] };
};

/**
 * Server-to-server call from this BFF to the API (docs/PLAN.md D5). Adds the storefront BFF key,
 * the customer's IP and the request id. Tokens come from httpOnly cookies and never reach the browser.
 */
export async function apiFetch<T>(path: string, options: FetchOptions = {}): Promise<T> {
  const { accessToken, ...init } = options;
  const env = serverEnv();
  const incoming = await headers();
  const clientIp =
    incoming.get('x-real-ip') ?? incoming.get('x-forwarded-for')?.split(',')[0]?.trim() ?? '';

  const response = await fetch(new URL(path, env.API_URL), {
    ...init,
    headers: {
      accept: 'application/json',
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      'x-mm-bff-key': env.BFF_KEY_STOREFRONT,
      ...(clientIp ? { 'x-mm-client-ip': clientIp } : {}),
      ...(incoming.get('x-request-id') ? { 'x-request-id': incoming.get('x-request-id')! } : {}),
      ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
    },
  });

  if (!response.ok) throw new ApiError(await parseProblem(response));
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/**
 * Cacheable public reads (catalog, home content): no per-request headers, so Next.js can cache the
 * result and revalidate it by tag when the admin publishes changes.
 */
export async function publicApiFetch<T>(
  path: string,
  cache: { revalidate?: number; tags?: string[] } = { revalidate: 300 },
): Promise<T> {
  const env = serverEnv();
  const response = await fetch(new URL(path, env.API_URL), {
    headers: { accept: 'application/json' },
    next: cache,
  });
  if (!response.ok) throw new ApiError(await parseProblem(response));
  return (await response.json()) as T;
}
