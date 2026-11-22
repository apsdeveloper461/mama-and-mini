import { z } from 'zod';
import { customerPasswordSchema, personNameSchema, pkMobileSchema } from './auth';
import { checkoutAddressSchema, storeOrderSchema } from './checkout';
import { ORDER_STATUSES, type OrderStatus } from './enums';
import { paginatedSchema, pageQuerySchema } from './pagination';
import { storeProductCardSchema } from './store';

/**
 * The signed-in customer's own pages (docs/PLAN.md §3.4, §5.4 "Account & tracking", §6.1):
 * orders with self-cancel, saved addresses, profile and wishlist.
 */

// ── Orders ─────────────────────────────────────────────────────────────────

/** A customer may cancel until the order is packed (PLAN §6.3). */
export const CUSTOMER_CANCELLABLE: readonly OrderStatus[] = ['pending_confirmation', 'confirmed'];

export const myOrdersQuerySchema = pageQuerySchema(10);

export const myOrderListItemSchema = z.object({
  orderNumber: z.string(),
  status: z.enum(ORDER_STATUSES),
  placedAt: z.string(),
  totalMinor: z.number().int(),
  itemCount: z.number().int(),
  /** Up to three product photos for the card. */
  thumbnails: z.array(z.string()),
});
export type MyOrderListItem = z.infer<typeof myOrderListItemSchema>;

export const myOrderListSchema = paginatedSchema(myOrderListItemSchema);
export type MyOrderList = z.infer<typeof myOrderListSchema>;

export const myOrderSchema = storeOrderSchema.extend({ canCancel: z.boolean() });
export type MyOrder = z.infer<typeof myOrderSchema>;

export const MY_CANCEL_REASONS = [
  'changed_mind',
  'ordered_by_mistake',
  'found_cheaper',
  'delivery_too_slow',
  'other',
] as const;
export type MyCancelReason = (typeof MY_CANCEL_REASONS)[number];

export const MY_CANCEL_REASON_LABELS: Record<MyCancelReason, string> = {
  changed_mind: 'I changed my mind',
  ordered_by_mistake: 'I ordered by mistake',
  found_cheaper: 'I found it cheaper elsewhere',
  delivery_too_slow: 'Delivery would take too long',
  other: 'Something else',
};

export const myOrderCancelSchema = z
  .object({ reason: z.enum(MY_CANCEL_REASONS), expectedStatus: z.enum(ORDER_STATUSES) })
  .strict();
export type MyOrderCancel = z.input<typeof myOrderCancelSchema>;

// ── Addresses ──────────────────────────────────────────────────────────────

export const ADDRESSES_MAX = 10;

export const myAddressInputSchema = checkoutAddressSchema
  .extend({
    label: z.string().trim().max(30, 'Use at most 30 characters').default(''),
    fullName: personNameSchema,
    phone: pkMobileSchema,
    isDefault: z.boolean().default(false),
  })
  .strict();
export type MyAddressInput = z.input<typeof myAddressInputSchema>;

export const myAddressSchema = z.object({
  id: z.uuid(),
  label: z.string().nullable(),
  fullName: z.string(),
  phone: z.string(),
  cityId: z.uuid(),
  city: z.string(),
  region: z.string(),
  area: z.string(),
  line1: z.string(),
  landmark: z.string().nullable(),
  postalCode: z.string().nullable(),
  isDefault: z.boolean(),
  /** False when the store stopped delivering to its city; it can't be used at checkout. */
  deliverable: z.boolean(),
});
export type MyAddress = z.infer<typeof myAddressSchema>;

export const myAddressListSchema = z.object({ data: z.array(myAddressSchema) });
export type MyAddressList = z.infer<typeof myAddressListSchema>;

// ── Profile ────────────────────────────────────────────────────────────────

export const myProfileSchema = z.object({
  name: z.string(),
  email: z.string(),
  emailVerified: z.boolean(),
  phone: z.string().nullable(),
  marketingOptIn: z.boolean(),
});
export type MyProfile = z.infer<typeof myProfileSchema>;

export const myProfileUpdateSchema = z
  .object({ name: personNameSchema, phone: pkMobileSchema, marketingOptIn: z.boolean() })
  .strict();
export type MyProfileUpdate = z.input<typeof myProfileUpdateSchema>;

export const myPasswordChangeSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password').max(200),
    newPassword: customerPasswordSchema,
  })
  .strict();
export type MyPasswordChange = z.input<typeof myPasswordChangeSchema>;

// ── Wishlist ───────────────────────────────────────────────────────────────

export const WISHLIST_MAX = 200;

export const myWishlistSchema = z.object({
  /** Newest first; products no longer on sale are left out. */
  data: z.array(storeProductCardSchema),
});
export type MyWishlist = z.infer<typeof myWishlistSchema>;

export const myWishlistIdsSchema = z.object({ productIds: z.array(z.uuid()) });
export type MyWishlistIds = z.infer<typeof myWishlistIdsSchema>;
