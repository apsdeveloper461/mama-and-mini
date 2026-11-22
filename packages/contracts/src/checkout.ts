import { z } from 'zod';
import { emailSchema, personNameSchema, pkMobileSchema } from './auth';
import { storeCartLineSchema } from './cart';
import { ORDER_STATUSES } from './enums';
import { quotePromoSchema } from './promotions';

/**
 * Cash-on-delivery checkout (docs/PLAN.md §3.3, §6.3, §7.1 "Order placement flow"). The API prices
 * everything from today's catalog and the city's delivery rate; the storefront only shows the quote
 * and sends back the total the shopper agreed to, so a changed price is never charged silently.
 */

// ── Settings ───────────────────────────────────────────────────────────────

export const codSettingsSchema = z
  .object({
    /** Largest order total accepted for cash on delivery. */
    maxOrderMinor: z.number().int().min(1),
    /** Orders a phone number may have open (not delivered, cancelled or returned) at once. */
    maxOpenOrdersPerPhone: z.number().int().min(1).max(20),
    /** Same phone and same items within this window is flagged as a possible duplicate. */
    duplicateWindowMinutes: z.number().int().min(0).max(1440),
    confirmationSlaHours: z.number().int().min(1).max(72),
    guestCheckoutEnabled: z.boolean(),
    botCheckEnabled: z.boolean(),
    returnWindowDays: z.number().int().min(0).max(60),
  })
  .strict();
export type CodSettings = z.infer<typeof codSettingsSchema>;

/** The header a checkout attempt sends so a double tap or a retry places one order, not two. */
export const IDEMPOTENCY_HEADER = 'idempotency-key';

// ── Quote ──────────────────────────────────────────────────────────────────

export const checkoutQuoteRequestSchema = z
  .object({ cityId: z.uuid({ message: 'Choose your city' }).optional() })
  .strict();
export type CheckoutQuoteRequest = z.infer<typeof checkoutQuoteRequestSchema>;

export const CHECKOUT_PROBLEMS = [
  'CART_EMPTY',
  'OUT_OF_STOCK',
  'SHIPPING_UNAVAILABLE',
  'COD_LIMIT_EXCEEDED',
] as const;

export const checkoutQuoteSchema = z.object({
  /** Only what can be bought now. */
  lines: z.array(storeCartLineSchema),
  itemCount: z.number().int(),
  subtotalMinor: z.number().int(),
  /** Null until a city is chosen. */
  delivery: z
    .object({
      cityId: z.uuid(),
      cityName: z.string(),
      available: z.boolean(),
      feeMinor: z.number().int().nullable(),
      freeOverMinor: z.number().int().nullable(),
      etaMinDays: z.number().int().nullable(),
      etaMaxDays: z.number().int().nullable(),
    })
    .nullable(),
  discountMinor: z.number().int(),
  /** The code on the cart, if any (docs/PLAN.md §6.5). */
  promo: quotePromoSchema.nullable(),
  /** Subtotal minus discount, plus delivery (once a delivering city is chosen). */
  totalMinor: z.number().int(),
  /** Why the order can't be placed yet, in words for the shopper. */
  problems: z.array(z.object({ code: z.enum(CHECKOUT_PROBLEMS), message: z.string() })),
  codMaxOrderMinor: z.number().int(),
});
export type CheckoutQuote = z.infer<typeof checkoutQuoteSchema>;

// ── Placing the order ──────────────────────────────────────────────────────

export const checkoutAddressSchema = z
  .object({
    cityId: z.uuid({ message: 'Choose your city' }),
    area: z
      .string()
      .trim()
      .min(2, 'Enter your area or neighbourhood')
      .max(120, 'Use at most 120 characters'),
    /** House, street and block. */
    line1: z
      .string()
      .trim()
      .min(3, 'Enter your house number and street')
      .max(200, 'Use at most 200 characters'),
    landmark: z.string().trim().max(120, 'Use at most 120 characters').default(''),
    postalCode: z
      .string()
      .trim()
      .regex(/^(\d{5})?$/, 'Postal codes have 5 digits')
      .default(''),
  })
  .strict();

export const placeOrderRequestSchema = z
  .object({
    contact: z
      .object({ name: personNameSchema, phone: pkMobileSchema, email: emailSchema })
      .strict(),
    address: checkoutAddressSchema,
    note: z.string().trim().max(300, 'Use at most 300 characters').default(''),
    /** The total the shopper saw; a different total means prices changed and nothing is placed. */
    expectedTotalMinor: z.number().int().min(0),
  })
  .strict();
export type PlaceOrderRequest = z.input<typeof placeOrderRequestSchema>;

export const placedOrderSchema = z.object({
  orderNumber: z.string(),
  /** Opens the confirmation page; only its hash is kept. */
  confirmationToken: z.string(),
  totalMinor: z.number().int(),
});
export type PlacedOrder = z.infer<typeof placedOrderSchema>;

// ── Viewing an order ───────────────────────────────────────────────────────

const orderNumberSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^MM-\d{4,10}$/, 'Order numbers look like MM-10234');

export const orderConfirmationRequestSchema = z
  .object({ orderNumber: orderNumberSchema, token: z.string().min(20).max(200) })
  .strict();

export const orderLookupRequestSchema = z
  .object({ orderNumber: orderNumberSchema, phone: pkMobileSchema })
  .strict();
export type OrderLookupRequest = z.input<typeof orderLookupRequestSchema>;

export const storeOrderSchema = z.object({
  orderNumber: z.string(),
  status: z.enum(ORDER_STATUSES),
  placedAt: z.string(),
  customerName: z.string(),
  lines: z.array(
    z.object({
      title: z.string(),
      variantTitle: z.string().nullable(),
      imageUrl: z.string().nullable(),
      quantity: z.number().int(),
      unitPriceMinor: z.number().int(),
      lineTotalMinor: z.number().int(),
    }),
  ),
  subtotalMinor: z.number().int(),
  discountMinor: z.number().int(),
  /** The promo code used, if any. */
  promoCode: z.string().nullable(),
  shippingMinor: z.number().int(),
  totalMinor: z.number().int(),
  delivery: z.object({
    city: z.string(),
    etaMinDays: z.number().int().nullable(),
    etaMaxDays: z.number().int().nullable(),
    /** The full address: only on the confirmation page, never on public tracking. */
    address: z
      .object({
        fullName: z.string(),
        phone: z.string(),
        area: z.string(),
        line1: z.string(),
        landmark: z.string().nullable(),
        postalCode: z.string().nullable(),
        region: z.string(),
      })
      .nullable(),
  }),
  /** Customer-visible history, oldest first (staff notes are never included). */
  timeline: z.array(z.object({ status: z.enum(ORDER_STATUSES), at: z.string() })),
  courier: z.object({ name: z.string(), trackingNumber: z.string() }).nullable(),
});
export type StoreOrder = z.infer<typeof storeOrderSchema>;
