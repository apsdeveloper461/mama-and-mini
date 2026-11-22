import { z } from 'zod';

/**
 * The shopping cart (docs/PLAN.md §5.4 Cart, §9.2 Cart). It lives on the server for guests (an
 * opaque token kept in an httpOnly cookie by the storefront) and for signed-in customers (their
 * account), and is merged when a guest signs in. Prices and stock are always the current ones.
 */

/** Per line: plenty for a family order, and a limit on cash-on-delivery risk. */
export const CART_QUANTITY_MAX = 10;

/** The header the storefront server sends a guest's cart token in. */
export const CART_TOKEN_HEADER = 'x-mm-cart-token';

const quantity = z
  .number({ message: 'Choose a quantity' })
  .int('Choose a whole number')
  .min(1, 'Choose at least 1')
  .max(CART_QUANTITY_MAX, `You can order up to ${CART_QUANTITY_MAX} of each item`);

export const cartItemInputSchema = z
  .object({ variantId: z.uuid({ message: 'Choose an option' }), quantity })
  .strict();
export type CartItemInput = z.infer<typeof cartItemInputSchema>;

export const cartItemUpdateSchema = z.object({ quantity }).strict();
export type CartItemUpdate = z.infer<typeof cartItemUpdateSchema>;

export const cartMergeSchema = z.object({ token: z.string().min(20).max(200) }).strict();

export const CART_LINE_STATUSES = ['ok', 'reduced', 'unavailable'] as const;
export type CartLineStatus = (typeof CART_LINE_STATUSES)[number];

export const storeCartLineSchema = z.object({
  variantId: z.uuid(),
  productId: z.uuid(),
  slug: z.string(),
  title: z.string(),
  /** The chosen size/colour; null for products without options. */
  variantTitle: z.string().nullable(),
  imageUrl: z.string().nullable(),
  unitPriceMinor: z.number().int(),
  compareAtMinor: z.number().int().nullable(),
  /** What the shopper asked for. */
  quantity: z.number().int(),
  /** How many can be bought right now (0 when sold out or no longer sold). */
  available: z.number().int(),
  /** ok; reduced: fewer in stock than asked for; unavailable: sold out or no longer sold. */
  status: z.enum(CART_LINE_STATUSES),
  /** Price × what can actually be bought. */
  lineTotalMinor: z.number().int(),
});
export type StoreCartLine = z.infer<typeof storeCartLineSchema>;

export const storeCartSchema = z.object({
  lines: z.array(storeCartLineSchema),
  /** Units that can be bought now (the header badge). */
  itemCount: z.number().int(),
  subtotalMinor: z.number().int(),
  /** Some lines need the shopper's attention before checkout. */
  hasIssues: z.boolean(),
});
export type StoreCart = z.infer<typeof storeCartSchema>;

/** A guest's first add returns the new cart's token, once; the storefront keeps it in a cookie. */
export const storeCartWithTokenSchema = storeCartSchema.extend({ token: z.string().optional() });
export type StoreCartWithToken = z.infer<typeof storeCartWithTokenSchema>;
