import 'server-only';
import { CART_TOKEN_HEADER, type StoreCart } from '@mm/contracts';
import { refreshTokens } from '@mm/bff';
import { cookies, headers } from 'next/headers';
import { ApiError, storeApi } from '@/lib/api/server';
import { serverEnv } from '@/lib/server-env';
import { SESSION_COOKIES, SESSION_COOKIE_OPTIONS, customerSession } from '@/lib/session/cookies';

/** A guest cart lives 30 days from its last change (the API's own limit). */
const CART_COOKIE_MAX_AGE = 30 * 24 * 60 * 60;

type CartCall = { method?: string; body?: unknown };

/**
 * Who the cart belongs to: a signed-in customer (their account's cart) or a guest (the token in an
 * httpOnly cookie). Read-only, so it is safe while rendering a page.
 */
export async function cartOwner(): Promise<
  { kind: 'customer' } | { kind: 'guest'; token: string | null }
> {
  const store = await cookies();
  if (store.get(SESSION_COOKIES.refresh)?.value) return { kind: 'customer' };
  return { kind: 'guest', token: store.get(SESSION_COOKIES.cart)?.value ?? null };
}

/** The cart while rendering a page (the proxy has already refreshed an expiring sign-in). */
export async function readCart(): Promise<StoreCart | null> {
  const owner = await cartOwner();
  try {
    if (owner.kind === 'customer') return await storeApi<StoreCart>('/v1/me/cart');
    if (!owner.token) return null;
    return await storeApi<StoreCart>('/v1/store/cart', {
      auth: false,
      headers: { [CART_TOKEN_HEADER]: owner.token },
    });
  } catch (error) {
    if (error instanceof ApiError && [401, 404].includes(error.problem.status)) return null;
    throw error;
  }
}

/**
 * A cart change from a server action. Signed-in customers whose access token has lapsed are
 * refreshed and retried once; if their session has ended they carry on as a guest.
 */
export async function cartAction<T>(suffix: string, call: CartCall = {}): Promise<T> {
  const store = await cookies();
  if (store.get(SESSION_COOKIES.refresh)?.value) {
    try {
      return await storeApi<T>(`/v1/me/cart${suffix}`, call);
    } catch (error) {
      if (!(error instanceof ApiError) || error.problem.status !== 401) throw error;
      const accessToken = await refreshSession();
      if (accessToken) return storeApi<T>(`/v1/me/cart${suffix}`, { ...call, accessToken });
    }
  }
  const token = store.get(SESSION_COOKIES.cart)?.value;
  const result = await storeApi<T & { token?: string }>(`/v1/store/cart${suffix}`, {
    ...call,
    auth: false,
    headers: token ? { [CART_TOKEN_HEADER]: token } : undefined,
  });
  if (result && typeof result === 'object' && 'token' in result && result.token) {
    rememberGuestCart(store, result.token);
    delete result.token;
  }
  return result;
}

/** Forgets a guest cart the API no longer knows (expired or merged). */
export async function forgetGuestCart(): Promise<void> {
  customerSession.expire(await cookies(), SESSION_COOKIES.cart);
}

/**
 * Right after sign-in or registration: the guest's cart joins the account's cart, and the guest
 * cookie goes. A failure here never blocks signing in.
 */
export async function mergeGuestCart(accessToken: string): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIES.cart)?.value;
  if (!token) return;
  try {
    await storeApi('/v1/me/cart/merge', { method: 'POST', body: { token }, accessToken });
  } catch {
    // The items stay in the guest cart, which simply expires.
  }
  customerSession.expire(store, SESSION_COOKIES.cart);
}

function rememberGuestCart(store: Awaited<ReturnType<typeof cookies>>, token: string) {
  store.set(SESSION_COOKIES.cart, token, {
    ...SESSION_COOKIE_OPTIONS,
    maxAge: CART_COOKIE_MAX_AGE,
  });
}

/** Rotates the customer's tokens; null (and signed out) when the session can't continue. */
async function refreshSession(): Promise<string | null> {
  const store = await cookies();
  const refreshToken = store.get(SESSION_COOKIES.refresh)?.value;
  if (!refreshToken) return null;
  const env = serverEnv();
  const refreshed = await refreshTokens(
    { apiUrl: env.API_URL, bffKey: env.BFF_KEY_STOREFRONT },
    '/v1/store/auth/refresh',
    refreshToken,
    await headers(),
  );
  if (!refreshed) {
    customerSession.clear(store);
    return null;
  }
  customerSession.write(store, refreshed);
  return refreshed.accessToken;
}
