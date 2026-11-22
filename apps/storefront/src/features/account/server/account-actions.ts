'use server';

import {
  myAddressInputSchema,
  myOrderCancelSchema,
  myPasswordChangeSchema,
  myProfileUpdateSchema,
  type MyAddressInput,
  type MyAddressList,
  type MyOrder,
  type MyOrderCancel,
  type MyPasswordChange,
  type MyProfile,
  type MyProfileUpdate,
  type MyWishlistIds,
} from '@mm/contracts';
import { refreshTokens } from '@mm/bff';
import { cookies, headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { ApiError, storeApi } from '@/lib/api/server';
import { serverEnv } from '@/lib/server-env';
import { SESSION_COOKIES, customerSession, secondsUntilExpiry } from '@/lib/session/cookies';
import { accountErrorMessage } from '../messages';

export type Result<T> =
  | { ok: true; data: T }
  | { ok: false; error?: string; fieldErrors?: Record<string, string>; signedOut?: boolean };

function issues(list: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>) {
  const fieldErrors: Record<string, string> = {};
  for (const issue of list) fieldErrors[issue.path.map(String).join('.')] ??= issue.message;
  return { ok: false as const, fieldErrors };
}

async function call<T>(path: string, method: string, body?: unknown): Promise<Result<T>> {
  try {
    return { ok: true, data: await storeApi<T>(path, { method, body }) };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    if (error.problem.status === 401) {
      return { ok: false, signedOut: true, error: 'Your session ended. Sign in again.' };
    }
    const fieldErrors: Record<string, string> = {};
    for (const item of error.problem.errors ?? []) fieldErrors[item.path] ??= item.message;
    return Object.keys(fieldErrors).length > 0 && error.problem.code === 'VALIDATION_FAILED'
      ? { ok: false, fieldErrors }
      : { ok: false, error: accountErrorMessage(error.problem) };
  }
}

const orderPath = (n: string) => `/v1/me/orders/${encodeURIComponent(n)}`;

export async function cancelMyOrder(
  orderNumber: string,
  input: MyOrderCancel,
): Promise<Result<MyOrder>> {
  const parsed = myOrderCancelSchema.safeParse(input);
  if (!parsed.success) return issues(parsed.error.issues);
  const result = await call<MyOrder>(`${orderPath(orderNumber)}/cancel`, 'POST', parsed.data);
  if (result.ok) {
    revalidatePath('/account');
    revalidatePath(`/account/orders/${orderNumber}`);
  }
  return result;
}

export async function saveMyAddress(
  id: string | null,
  input: MyAddressInput,
): Promise<Result<MyAddressList>> {
  const parsed = myAddressInputSchema.safeParse(input);
  if (!parsed.success) return issues(parsed.error.issues);
  const result = id
    ? await call<MyAddressList>(`/v1/me/addresses/${id}`, 'PUT', parsed.data)
    : await call<MyAddressList>('/v1/me/addresses', 'POST', parsed.data);
  if (result.ok) revalidatePath('/account/addresses');
  return result;
}

export async function deleteMyAddress(id: string): Promise<Result<MyAddressList>> {
  const result = await call<MyAddressList>(`/v1/me/addresses/${id}`, 'DELETE');
  if (result.ok) revalidatePath('/account/addresses');
  return result;
}

export async function makeMyDefaultAddress(id: string): Promise<Result<MyAddressList>> {
  const result = await call<MyAddressList>(`/v1/me/addresses/${id}/default`, 'POST');
  if (result.ok) revalidatePath('/account/addresses');
  return result;
}

export async function updateMyProfile(input: MyProfileUpdate): Promise<Result<MyProfile>> {
  const parsed = myProfileUpdateSchema.safeParse(input);
  if (!parsed.success) return issues(parsed.error.issues);
  const result = await call<MyProfile>('/v1/me/profile', 'PATCH', parsed.data);
  if (result.ok) {
    revalidatePath('/account');
    revalidatePath('/account/profile');
  }
  return result;
}

export async function changeMyPassword(input: MyPasswordChange): Promise<Result<null>> {
  const parsed = myPasswordChangeSchema.safeParse(input);
  if (!parsed.success) return issues(parsed.error.issues);
  const result = await call<null>('/v1/me/password', 'POST', parsed.data);
  return result.ok ? { ok: true, data: null } : result;
}

/**
 * Product pages sit outside the proxy that keeps the session fresh, so the wishlist actions renew
 * an expiring access token themselves. False when there is no session to renew.
 */
async function freshSession(): Promise<boolean> {
  const store = await cookies();
  const refresh = store.get(SESSION_COOKIES.refresh)?.value;
  if (!refresh) return false;
  if (secondsUntilExpiry(store.get(SESSION_COOKIES.access)?.value) >= 60) return true;
  const env = serverEnv();
  const tokens = await refreshTokens(
    { apiUrl: env.API_URL, bffKey: env.BFF_KEY_STOREFRONT },
    '/v1/store/auth/refresh',
    refresh,
    await headers(),
  );
  if (!tokens) {
    customerSession.clear(store);
    return false;
  }
  customerSession.write(store, tokens);
  return true;
}

/** For the heart button: whether the visitor is signed in and has this product saved. */
export async function wishlistState(
  productId: string,
): Promise<{ signedIn: boolean; saved: boolean }> {
  if (!(await freshSession())) return { signedIn: false, saved: false };
  const result = await call<MyWishlistIds>('/v1/me/wishlist/ids', 'GET');
  if (!result.ok) return { signedIn: !result.signedOut, saved: false };
  return { signedIn: true, saved: result.data.productIds.includes(productId) };
}

export async function setWishlisted(
  productId: string,
  saved: boolean,
): Promise<Result<MyWishlistIds>> {
  if (!(await freshSession())) {
    return { ok: false, signedOut: true, error: 'Sign in to save to your wishlist.' };
  }
  const result = await call<MyWishlistIds>(
    `/v1/me/wishlist/${encodeURIComponent(productId)}`,
    saved ? 'PUT' : 'DELETE',
  );
  if (result.ok) revalidatePath('/account/wishlist');
  return result;
}
