'use server';

import {
  IDEMPOTENCY_HEADER,
  cartPromoInputSchema,
  orderLookupRequestSchema,
  placeOrderRequestSchema,
  type CartPromo,
  type CheckoutQuote,
  type ErrorCode,
  type PlacedOrder,
  type PlaceOrderRequest,
  type StoreOrder,
} from '@mm/contracts';
import { ApiError, storeApi } from '@/lib/api/server';
import { forgetGuestCart, shopperApi } from '@/features/cart/server/cart-session';

export type QuoteResult = { ok: true; quote: CheckoutQuote } | { ok: false; error: string };

/** Today's prices and the delivery fee for a city. */
export async function getQuote(cityId: string | null): Promise<QuoteResult> {
  try {
    const quote = await shopperApi<CheckoutQuote>(
      { me: '/v1/me/checkout/quote', guest: '/v1/store/checkout/quote' },
      { method: 'POST', body: cityId ? { cityId } : {} },
    );
    return { ok: true, quote };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return { ok: false, error: error.problem.detail ?? error.problem.title };
  }
}

export type PlaceResult =
  | { ok: true; orderNumber: string; token: string }
  | {
      ok: false;
      code: ErrorCode | 'NETWORK';
      error?: string;
      fieldErrors?: Record<string, string>;
    };

/**
 * Places the order. The same idempotency key is sent on every retry of one checkout, so a double
 * tap or a dropped connection can never place two orders.
 */
export async function placeOrder(
  input: PlaceOrderRequest,
  idempotencyKey: string,
): Promise<PlaceResult> {
  const parsed = placeOrderRequestSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[issue.path.join('.')] ??= issue.message;
    return { ok: false, code: 'VALIDATION_FAILED', fieldErrors };
  }
  if (!/^[A-Za-z0-9_-]{16,100}$/.test(idempotencyKey)) {
    return { ok: false, code: 'VALIDATION_FAILED', error: 'Please reload the page and try again.' };
  }
  try {
    const placed = await shopperApi<PlacedOrder>(
      { me: '/v1/me/orders', guest: '/v1/store/orders' },
      { method: 'POST', body: input, headers: { [IDEMPOTENCY_HEADER]: idempotencyKey } },
    );
    // The cart became the order.
    await forgetGuestCart();
    return { ok: true, orderNumber: placed.orderNumber, token: placed.confirmationToken };
  } catch (error) {
    if (!(error instanceof ApiError)) {
      return {
        ok: false,
        code: 'NETWORK',
        error: "We couldn't reach the store. Your details are still here: please try again.",
      };
    }
    const fieldErrors: Record<string, string> = {};
    for (const item of error.problem.errors ?? []) fieldErrors[item.path] ??= item.message;
    return {
      ok: false,
      code: error.problem.code,
      error: error.problem.detail ?? error.problem.title,
      ...(Object.keys(fieldErrors).length > 0 ? { fieldErrors } : {}),
    };
  }
}

export type TrackResult = { ok: true; order: StoreOrder } | { ok: false; error: string };

/** Guest order tracking by order number and phone. */
export async function trackOrder(orderNumber: string, phone: string): Promise<TrackResult> {
  const parsed = orderLookupRequestSchema.safeParse({ orderNumber, phone });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Check the details.' };
  }
  try {
    const order = await storeApi<StoreOrder>('/v1/store/orders/lookup', {
      method: 'POST',
      body: { orderNumber, phone },
      auth: false,
    });
    return { ok: true, order };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    if (error.problem.status === 429) {
      return { ok: false, error: 'Too many tries. Please wait a few minutes and try again.' };
    }
    return { ok: false, error: error.problem.detail ?? error.problem.title };
  }
}

export type PromoResult = { ok: true; quote: CheckoutQuote } | { ok: false; error: string };

/**
 * Puts a promo code on the cart and returns the new quote. The API checks the code against the
 * cart and limits how many codes can be tried, so codes can't be guessed.
 */
export async function applyPromo(code: string, cityId: string | null): Promise<PromoResult> {
  const parsed = cartPromoInputSchema.safeParse({ code });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Enter a code' };
  }
  try {
    await shopperApi<CartPromo>(
      { me: '/v1/me/cart/promo', guest: '/v1/store/cart/promo' },
      { method: 'PUT', body: parsed.data },
    );
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    if (error.problem.status === 429) {
      return { ok: false, error: 'Too many codes tried. Please wait a few minutes and try again.' };
    }
    return { ok: false, error: error.problem.detail ?? error.problem.title };
  }
  const quote = await getQuote(cityId);
  return quote.ok ? quote : { ok: false, error: quote.error };
}

/** Takes the code off the cart and returns the new quote. */
export async function removePromo(cityId: string | null): Promise<PromoResult> {
  try {
    await shopperApi<CartPromo>(
      { me: '/v1/me/cart/promo', guest: '/v1/store/cart/promo' },
      { method: 'DELETE' },
    );
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return { ok: false, error: error.problem.detail ?? error.problem.title };
  }
  const quote = await getQuote(cityId);
  return quote.ok ? quote : { ok: false, error: quote.error };
}
