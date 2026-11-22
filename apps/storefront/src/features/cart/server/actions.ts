'use server';

import {
  cartItemInputSchema,
  cartItemUpdateSchema,
  type CartItemInput,
  type StoreCart,
} from '@mm/contracts';
import { ApiError } from '@/lib/api/server';
import { cartAction, cartOwner, forgetGuestCart } from './cart-session';

export type CartResult = { ok: true; cart: StoreCart } | { ok: false; error: string };

/** API problems as one friendly sentence (stock limits, expired carts, sign-in ended). */
async function failure(error: unknown): Promise<{ ok: false; error: string }> {
  if (!(error instanceof ApiError)) throw error;
  if (error.problem.status === 404 && /cart/i.test(error.problem.detail ?? '')) {
    await forgetGuestCart();
    return { ok: false, error: 'Your cart had expired. Please add the item again.' };
  }
  if (error.problem.status === 429) {
    return { ok: false, error: 'That was a lot of changes at once. Please wait a moment.' };
  }
  return { ok: false, error: error.problem.detail ?? error.problem.title };
}

export async function addToCart(input: CartItemInput): Promise<CartResult> {
  const parsed = cartItemInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Try again.' };
  try {
    return {
      ok: true,
      cart: await cartAction<StoreCart>('/items', { method: 'POST', body: parsed.data }),
    };
  } catch (error) {
    return failure(error);
  }
}

export async function updateCartLine(variantId: string, quantity: number): Promise<CartResult> {
  const parsed = cartItemUpdateSchema.safeParse({ quantity });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Try again.' };
  try {
    return {
      ok: true,
      cart: await cartAction<StoreCart>(`/items/${encodeURIComponent(variantId)}`, {
        method: 'PATCH',
        body: parsed.data,
      }),
    };
  } catch (error) {
    return failure(error);
  }
}

export async function removeCartLine(variantId: string): Promise<CartResult> {
  try {
    return {
      ok: true,
      cart: await cartAction<StoreCart>(`/items/${encodeURIComponent(variantId)}`, {
        method: 'DELETE',
      }),
    };
  } catch (error) {
    return failure(error);
  }
}

/** The current cart for the header badge and mini-cart; null when there isn't one yet. */
export async function currentCart(): Promise<StoreCart | null> {
  const owner = await cartOwner();
  // A guest who hasn't added anything has no cart to ask for.
  if (owner.kind === 'guest' && !owner.token) return null;
  try {
    return await cartAction<StoreCart>('');
  } catch (error) {
    if (error instanceof ApiError && error.problem.status === 404) {
      await forgetGuestCart();
      return null;
    }
    if (error instanceof ApiError) return null;
    throw error;
  }
}
