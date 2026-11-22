import { formatPKR } from '@mm/utils';
import { z } from 'zod';
import { paginatedSchema, pageQuerySchema } from './pagination';

/**
 * Promo codes (docs/PLAN.md §6.5). One code per order, worked out only on the server. Dates are
 * whole days in Pakistan time: a code starts at the start of `startsOn` and ends at the end of
 * `endsOn`.
 */

export const PROMO_TYPES = ['percentage', 'fixed', 'free_shipping'] as const;
export type PromoType = (typeof PROMO_TYPES)[number];

export const PROMO_TYPE_LABELS: Record<PromoType, string> = {
  percentage: 'Percentage off',
  fixed: 'Amount off',
  free_shipping: 'Free delivery',
};

export const PROMO_STATUSES = ['active', 'scheduled', 'expired', 'used_up', 'disabled'] as const;
export type PromoStatus = (typeof PROMO_STATUSES)[number];

export const PROMO_STATUS_LABELS: Record<PromoStatus, string> = {
  active: 'Active',
  scheduled: 'Scheduled',
  expired: 'Expired',
  used_up: 'Used up',
  disabled: 'Turned off',
};

export const PROMO_PERCENT_MAX = 90;
export const PROMO_TARGETS_MAX = 50;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const dateSchema = z
  .string()
  .regex(DATE, 'Choose a date')
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)), 'Choose a date');

/** Codes are stored in capitals; shoppers can type them in any case. */
export const promoCodeSchema = z
  .string({ error: 'Enter a code' })
  .trim()
  .toUpperCase()
  .regex(
    /^[A-Z0-9][A-Z0-9_-]{2,23}$/,
    'Use 3 to 24 letters or numbers (dashes and underscores are fine)',
  );

// ── Admin ──────────────────────────────────────────────────────────────────

export const adminPromoInputSchema = z
  .object({
    code: promoCodeSchema,
    /** Staff only: what it's for, e.g. "Eid newsletter". */
    description: z.string().trim().max(120, 'Use at most 120 characters').default(''),
    type: z.enum(PROMO_TYPES, { error: 'Choose a type' }),
    /** Percentage points for `percentage`, paisa for `fixed`, unused for `free_shipping`. */
    value: z.number().int().min(0).default(0),
    /** Most a percentage code takes off. */
    maxDiscountMinor: z.number().int().positive('Enter an amount above 0').nullable().default(null),
    minSubtotalMinor: z.number().int().min(0, 'Enter 0 or more').default(0),
    startsOn: dateSchema.nullable().default(null),
    endsOn: dateSchema.nullable().default(null),
    /** Orders in total; null for no limit. */
    maxUses: z.number().int().min(1, 'Enter 1 or more').nullable().default(null),
    perCustomerLimit: z
      .number({ error: 'Enter a number' })
      .int()
      .min(1, 'Enter 1 or more')
      .max(100, 'Use at most 100')
      .default(1),
    firstOrderOnly: z.boolean().default(false),
    excludeSaleItems: z.boolean().default(false),
    isActive: z.boolean().default(true),
    /** Only items in these categories (and their sub-categories) count; empty means all. */
    includeCategoryIds: z.array(z.uuid()).max(PROMO_TARGETS_MAX).default([]),
    excludeCategoryIds: z.array(z.uuid()).max(PROMO_TARGETS_MAX).default([]),
  })
  .strict()
  .superRefine((promo, ctx) => {
    if (promo.type === 'percentage' && (promo.value < 1 || promo.value > PROMO_PERCENT_MAX)) {
      ctx.addIssue({
        code: 'custom',
        path: ['value'],
        message: `Enter a percentage from 1 to ${PROMO_PERCENT_MAX}`,
      });
    }
    if (promo.type === 'fixed' && promo.value < 100) {
      ctx.addIssue({ code: 'custom', path: ['value'], message: 'Enter an amount of Rs 1 or more' });
    }
    if (promo.startsOn && promo.endsOn && promo.endsOn < promo.startsOn) {
      ctx.addIssue({
        code: 'custom',
        path: ['endsOn'],
        message: 'The end date must be on or after the start date',
      });
    }
    const both = promo.includeCategoryIds.filter((id) => promo.excludeCategoryIds.includes(id));
    if (both.length > 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['excludeCategoryIds'],
        message: 'A category can’t be both included and left out',
      });
    }
  });
export type AdminPromoInput = z.input<typeof adminPromoInputSchema>;

export const adminPromoUpdateSchema = z
  .object({ promo: adminPromoInputSchema, version: z.number().int().min(1) })
  .strict();
export type AdminPromoUpdate = z.input<typeof adminPromoUpdateSchema>;

export const adminPromoSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  description: z.string(),
  type: z.enum(PROMO_TYPES),
  value: z.number().int(),
  maxDiscountMinor: z.number().int().nullable(),
  minSubtotalMinor: z.number().int(),
  startsOn: z.string().nullable(),
  endsOn: z.string().nullable(),
  maxUses: z.number().int().nullable(),
  usedCount: z.number().int(),
  perCustomerLimit: z.number().int(),
  firstOrderOnly: z.boolean(),
  excludeSaleItems: z.boolean(),
  isActive: z.boolean(),
  includeCategoryIds: z.array(z.uuid()),
  excludeCategoryIds: z.array(z.uuid()),
  status: z.enum(PROMO_STATUSES),
  /** "10% off orders over Rs 2,000, up to Rs 500 off, until 30 Dec 2026". */
  summary: z.string(),
  /** Total taken off orders that weren't cancelled. */
  discountGivenMinor: z.number().int(),
  version: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type AdminPromo = z.infer<typeof adminPromoSchema>;

export const adminPromoListQuerySchema = pageQuerySchema(25).extend({
  status: z.enum(PROMO_STATUSES).optional(),
  q: z.string().trim().max(40).optional(),
});
export type AdminPromoListQuery = z.input<typeof adminPromoListQuerySchema>;

export const adminPromoListSchema = paginatedSchema(adminPromoSchema);
export type AdminPromoList = z.infer<typeof adminPromoListSchema>;

export const adminPromoRedemptionSchema = z.object({
  orderNumber: z.string(),
  customerName: z.string(),
  discountMinor: z.number().int(),
  createdAt: z.string(),
  /** The order was cancelled and the use given back. */
  released: z.boolean(),
});
export const adminPromoRedemptionsSchema = z.object({
  data: z.array(adminPromoRedemptionSchema),
});
export type AdminPromoRedemptions = z.infer<typeof adminPromoRedemptionsSchema>;

// ── Storefront ─────────────────────────────────────────────────────────────

/** What a shopper types: anything up to 40 characters; unknown codes get a friendly "not found". */
export const cartPromoInputSchema = z
  .object({
    code: z
      .string({ error: 'Enter a code' })
      .trim()
      .toUpperCase()
      .min(1, 'Enter a code')
      .max(40, 'That code is too long'),
  })
  .strict();
export type CartPromoInput = z.input<typeof cartPromoInputSchema>;

export const cartPromoSchema = z.object({ code: z.string().nullable() });
export type CartPromo = z.infer<typeof cartPromoSchema>;

/** The code on the checkout quote: what it takes off now, or why it doesn't apply. */
export const quotePromoSchema = z.object({
  code: z.string(),
  summary: z.string(),
  discountMinor: z.number().int(),
  freeDelivery: z.boolean(),
  /** Why the code isn't taking anything off right now, e.g. "Add Rs 450 more to use SAVE10". */
  problem: z.string().nullable(),
});
export type QuotePromo = z.infer<typeof quotePromoSchema>;

// ── Words ──────────────────────────────────────────────────────────────────

type Describable = Pick<
  AdminPromo,
  | 'type'
  | 'value'
  | 'maxDiscountMinor'
  | 'minSubtotalMinor'
  | 'endsOn'
  | 'perCustomerLimit'
  | 'firstOrderOnly'
  | 'excludeSaleItems'
> & { categoryRule?: 'some' | 'excludes' | null };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayLabel = (date: string) => {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  return `${day} ${MONTHS[month - 1]} ${year}`;
};

/** A promo in one plain sentence, for staff and shoppers alike. */
export function describePromo(promo: Describable): string {
  const parts: string[] = [];
  const over = promo.minSubtotalMinor > 0 ? ` over ${formatPKR(promo.minSubtotalMinor)}` : '';
  const what =
    promo.categoryRule === 'some'
      ? 'selected items'
      : promo.categoryRule === 'excludes'
        ? 'most items'
        : null;
  if (promo.type === 'percentage') {
    parts.push(`${promo.value}% off ${what ?? 'orders'}${what ? ` in orders${over}` : over}`);
    if (promo.maxDiscountMinor) parts.push(`up to ${formatPKR(promo.maxDiscountMinor)} off`);
  } else if (promo.type === 'fixed') {
    parts.push(`${formatPKR(promo.value)} off ${what ? `${what} in orders` : 'orders'}${over}`);
  } else {
    parts.push(`Free delivery on orders${over}`);
  }
  if (promo.excludeSaleItems && promo.type !== 'free_shipping') parts.push('not on sale items');
  if (promo.firstOrderOnly) parts.push('first order only');
  else if (promo.perCustomerLimit === 1) parts.push('one use per customer');
  else parts.push(`${promo.perCustomerLimit} uses per customer`);
  if (promo.endsOn) parts.push(`until ${dayLabel(promo.endsOn)}`);
  return parts.join(', ');
}
