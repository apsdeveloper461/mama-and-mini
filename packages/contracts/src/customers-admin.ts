import { z } from 'zod';
import { ORDER_STATUSES } from './enums';
import { adminPageQuerySchema, paginatedSchema } from './pagination';

/**
 * Admin customers and the Overview dashboard (docs/PLAN.md §5.5 "Customers", "Overview", §6.1).
 * Customers are shoppers with an account; guests are reached through their orders.
 */

export const CUSTOMER_STATUSES = ['active', 'disabled'] as const;
export type CustomerStatus = (typeof CUSTOMER_STATUSES)[number];

export const adminCustomerListQuerySchema = adminPageQuerySchema.extend({
  /** Name, email or phone (any format). */
  q: z.string().trim().max(100).optional(),
  status: z.enum(CUSTOMER_STATUSES).optional(),
  codBlocked: z.enum(['true', 'false']).optional(),
});
export type AdminCustomerListQuery = z.input<typeof adminCustomerListQuerySchema>;

const contactFields = {
  /** Masked (a••••@gmail.com) for staff without `customer:read_pii`. */
  email: z.string(),
  /** Masked (+92 300 ••• 4567) for staff without `customer:read_pii`; null if never given. */
  phone: z.string().nullable(),
};

export const adminCustomerListItemSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  ...contactFields,
  status: z.enum(CUSTOMER_STATUSES),
  emailVerified: z.boolean(),
  codBlocked: z.boolean(),
  orderCount: z.number().int(),
  /** Delivered orders only: money actually collected. */
  spentMinor: z.number().int(),
  lastOrderAt: z.string().nullable(),
  createdAt: z.string(),
});
export type AdminCustomerListItem = z.infer<typeof adminCustomerListItemSchema>;

export const adminCustomerListSchema = paginatedSchema(adminCustomerListItemSchema);
export type AdminCustomerList = z.infer<typeof adminCustomerListSchema>;

export const adminCustomerSchema = adminCustomerListItemSchema.extend({
  contactsVisible: z.boolean(),
  codBlockReason: z.string().nullable(),
  marketingOptIn: z.boolean(),
  lastLoginAt: z.string().nullable(),
  activeSessions: z.number().int(),
  /** Orders with this account, or placed as a guest with its phone number; newest first. */
  orders: z.array(
    z.object({
      orderNumber: z.string(),
      status: z.enum(ORDER_STATUSES),
      totalMinor: z.number().int(),
      placedAt: z.string(),
      asGuest: z.boolean(),
    }),
  ),
  /** Delivered, cancelled and returned counts: how reliable cash on delivery has been. */
  outcomes: z.object({
    delivered: z.number().int(),
    cancelled: z.number().int(),
    returned: z.number().int(),
  }),
  notes: z.array(
    z.object({ id: z.uuid(), note: z.string(), author: z.string(), createdAt: z.string() }),
  ),
});
export type AdminCustomer = z.infer<typeof adminCustomerSchema>;

const reason = z
  .string()
  .trim()
  .min(3, 'Add a short reason for the team')
  .max(300, 'Use at most 300 characters');

export const customerStatusChangeSchema = z
  .object({ status: z.enum(CUSTOMER_STATUSES), reason })
  .strict();
export type CustomerStatusChange = z.input<typeof customerStatusChangeSchema>;

export const customerCodBlockSchema = z
  .object({ blocked: z.boolean(), reason: reason.optional() })
  .strict()
  .refine((input) => !input.blocked || Boolean(input.reason), {
    path: ['reason'],
    message: 'Add a short reason for the team',
  });
export type CustomerCodBlock = z.input<typeof customerCodBlockSchema>;

export const customerNoteSchema = z
  .object({
    note: z.string().trim().min(2, 'Write a note').max(1000, 'Use at most 1000 characters'),
  })
  .strict();
export type CustomerNote = z.input<typeof customerNoteSchema>;

// ── Guest numbers (order page) ─────────────────────────────────────────────

/** Block or unblock cash on delivery for the phone number an order was placed with. */
export const phoneCodBlockSchema = customerCodBlockSchema;
export type PhoneCodBlock = CustomerCodBlock;

// ── Overview ───────────────────────────────────────────────────────────────

export const adminDashboardSchema = z.object({
  today: z.object({ orders: z.number().int(), bookedMinor: z.number().int() }),
  /** The last 7 days in Pakistan time, oldest first (today last). */
  week: z.array(
    z.object({ date: z.string(), orders: z.number().int(), bookedMinor: z.number().int() }),
  ),
  queues: z.object({
    needsConfirmation: z.number().int(),
    overdue: z.number().int(),
    toPack: z.number().int(),
    toShip: z.number().int(),
    deliveryProblems: z.number().int(),
    returns: z.number().int(),
  }),
  stock: z.object({ low: z.number().int(), out: z.number().int() }),
  /** Emails to customers that failed for good in the last 7 days. */
  failedEmails: z.number().int(),
  /** Reviews waiting for a moderator. */
  pendingReviews: z.number().int(),
  setup: z.object({
    hasProducts: z.boolean(),
    hasDeliveryRates: z.boolean(),
    hasTeam: z.boolean(),
    trustClaimsConfirmed: z.boolean(),
  }),
});
export type AdminDashboard = z.infer<typeof adminDashboardSchema>;
