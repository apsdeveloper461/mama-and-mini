import { problemDetailsSchema, type ProblemDetails, type RefreshResponse } from '@mm/contracts';

/** A problem-details error from the API, carried through to UI code that maps `code` to copy. */
export class ApiError extends Error {
  constructor(readonly problem: ProblemDetails) {
    super(problem.detail ?? problem.title);
    this.name = 'ApiError';
  }
}

export async function parseProblem(response: Response): Promise<ProblemDetails> {
  const parsed = problemDetailsSchema.safeParse(await response.json().catch(() => null));
  if (parsed.success) return parsed.data;
  return {
    type: 'about:blank',
    title: 'Something went wrong',
    status: response.status,
    code: response.status >= 500 ? 'INTERNAL' : 'CONFLICT',
  };
}

/** The visitor's IP as forwarded by the platform (Vercel sets x-real-ip / x-forwarded-for). */
export function clientIpFrom(headers: Headers): string | undefined {
  return headers.get('x-real-ip') ?? headers.get('x-forwarded-for')?.split(',')[0]?.trim();
}

export interface BffTarget {
  apiUrl: string;
  /** This app's BFF key: proves to the API which server is calling (docs/PLAN.md §10.3). */
  bffKey: string;
}

export interface BffCall {
  method?: string;
  body?: unknown;
  accessToken?: string;
  /** The incoming request's headers, to forward the visitor's IP, user agent and request id. */
  incoming?: Headers;
  cache?: RequestInit['cache'];
  /** Next.js data-cache options for cacheable public reads. */
  next?: { revalidate?: number | false; tags?: string[] };
  /** Extra request headers, such as the guest cart token. */
  headers?: Record<string, string>;
}

/**
 * Server-to-server call to the API, returning the raw response (for downloads such as CSV).
 * Throws ApiError with the API's problem details when the API answers with an error.
 */
export async function callApiRaw(
  target: BffTarget,
  path: string,
  call: BffCall = {},
): Promise<Response> {
  const incoming = call.incoming;
  const clientIp = incoming ? clientIpFrom(incoming) : undefined;
  const userAgent = incoming?.get('user-agent');
  const requestId = incoming?.get('x-request-id');

  const init: RequestInit & { next?: BffCall['next'] } = {
    method: call.method ?? 'GET',
    headers: {
      accept: 'application/json',
      'x-mm-bff-key': target.bffKey,
      ...(call.body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(clientIp ? { 'x-mm-client-ip': clientIp } : {}),
      ...(userAgent ? { 'user-agent': userAgent } : {}),
      ...(requestId ? { 'x-request-id': requestId } : {}),
      ...(call.accessToken ? { authorization: `Bearer ${call.accessToken}` } : {}),
      ...call.headers,
    },
    ...(call.body !== undefined ? { body: JSON.stringify(call.body) } : {}),
    ...(call.cache ? { cache: call.cache } : {}),
    ...(call.next ? { next: call.next } : {}),
  };
  const response = await fetch(new URL(path, target.apiUrl), init);
  if (!response.ok) throw new ApiError(await parseProblem(response));
  return response;
}

/** Server-to-server call to the API. Throws ApiError with the API's problem details on failure. */
export async function callApi<T>(target: BffTarget, path: string, call: BffCall = {}): Promise<T> {
  const response = await callApiRaw(target, path, call);
  if (response.status === 204) return undefined as T;
  // 202 Accepted may or may not carry a body (an import's progress vs. "email sent").
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** Rotates a refresh token; null when the session can't be refreshed (expired, revoked, offline). */
export async function refreshTokens(
  target: BffTarget,
  path: string,
  refreshToken: string,
  incoming: Headers,
): Promise<RefreshResponse | null> {
  try {
    return await callApi<RefreshResponse>(target, path, {
      method: 'POST',
      body: { refreshToken },
      incoming,
      cache: 'no-store',
    });
  } catch {
    return null;
  }
}
