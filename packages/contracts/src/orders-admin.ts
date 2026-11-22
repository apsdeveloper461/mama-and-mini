import { z } from 'zod';
import { pkMobileSchema, personNameSchema } from './auth';
import { ORDER_STATUSES, type OrderStatus } from './enums';
import { adminPageQuerySchema, paginatedSchema } from './pagination';
import type { Permission } from './permissions';

/**
 * Admin order workflow (docs/PLAN.md §3.5, §6.4). The API enforces the status table; the admin app
 * only uses it to offer the right buttons.
 */

// ── Status machine ─────────────────────────────────────────────────────────

/** Where an order may go next from each status (PLAN §6.4). */
export const ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending_confirmation: ['confirmed', 'cancelled'],
  confirmed: ['packed', 'cancelled'],
  packed: ['shipped', 'cancelled'],
  shipped: ['delivered', 'delivery_failed'],
  delivery_failed: ['shipped', 'returned'],
  delivered: ['return_requested'],
  return_requested: ['returned', 'delivered'],
  returned: ['refunded'],
  refunded: [],
  cancelled: [],
};

/** The permission a move needs beyond `order:update_status`. */
export function transitionPermission(from: OrderStatus, to: OrderStatus): Permission {
  return to === 'cancelled' && from === 'packed' ? 'order:cancel' : 'order:update_status';
}

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from].includes(to);
}

/** A status change that must explain itself in the internal note. */
export function transitionNeedsReason(from: OrderStatus, to: OrderStatus): boolean {
  return (
    to === 'cancelled' ||
    to === 'delivery_failed' ||
    (from === 'return_requested' && to === 'delivered') ||
    (from === 'delivery_failed' && to === 'returned')
  );
}

/** What staff press: "Mark as packed", not "Packed". */
export const ORDER_ACTION_LABELS: Record<OrderStatus, string> = {
  pending_confirmation: 'Back to pending',
  confirmed: 'Confirm order',
  packed: 'Mark as packed',
  shipped: 'Mark as shipped',
  delivery_failed: 'Delivery failed',
  delivered: 'Mark as delivered',
  return_requested: 'Start a return',
  returned: 'Mark as returned',
  refunded: 'Record refund',
  cancelled: 'Cancel order',
};

export const RISK_FLAGS = [
  'first_order',
  'possible_duplicate',
  'high_value',
  'prior_cancellations',
] as const;
export type RiskFlag = (typeof RISK_FLAGS)[number];

export const RISK_FLAG_LABELS: Record<RiskFlag, string> = {
  first_order: 'First order',
  possible_duplicate: 'Possible duplicate',
  high_value: 'High value',
  prior_cancellations: 'Earlier cancelled or returned',
};

export const REFUND_METHODS = ['bank_transfer', 'easypaisa', 'jazzcash', 'cash'] as const;
export type RefundMethod = (typeof REFUND_METHODS)[number];

export const REFUND_METHOD_LABELS: Record<RefundMethod, string> = {
  bank_transfer: 'Bank transfer',
  easypaisa: 'Easypaisa',
  jazzcash: 'JazzCash',
  cash: 'Cash',
};

export const RESTOCK_DECISIONS = ['restock', 'write_off'] as const;
export type RestockDecision = (typeof RESTOCK_DECISIONS)[number];

// ── List ───────────────────────────────────────────────────────────────────

/** Saved views (PLAN §6.6): each is a queue staff work through, oldest first. */
export const ORDER_VIEWS = [
  'needs_confirmation',
  'to_pack',
  'to_ship',
  'in_transit',
  'problems',
  'returns',
] as const;
export type OrderView = (typeof ORDER_VIEWS)[number];

export const ORDER_VIEW_STATUSES: Record<OrderView, readonly OrderStatus[]> = {
  needs_confirmation: ['pending_confirmation'],
  to_pack: ['confirmed'],
  to_ship: ['packed'],
  in_transit: ['shipped'],
  problems: ['delivery_failed'],
  returns: ['return_requested', 'returned'],
};

export const ORDER_VIEW_LABELS: Record<OrderView, string> = {
  needs_confirmation: 'Needs confirmation',
  to_pack: 'To pack',
  to_ship: 'To ship',
  in_transit: 'In transit',
  problems: 'Delivery problems',
  returns: 'Returns',
};

export const adminOrderListQuerySchema = adminPageQuerySchema.extend({
  /** Order number, name, phone (any format) or email. */
  q: z.string().trim().max(100).optional(),
  view: z.enum(ORDER_VIEWS).optional(),
  status: z.enum(ORDER_STATUSES).optional(),
});
export type AdminOrderListQuery = z.input<typeof adminOrderListQuerySchema>;

export const adminOrderListItemSchema = z.object({
  id: z.uuid(),
  orderNumber: z.string(),
  status: z.enum(ORDER_STATUSES),
  placedAt: z.string(),
  customerName: z.string(),
  phoneE164: z.string(),
  city: z.string(),
  itemCount: z.number().int(),
  totalMinor: z.number().int(),
  riskFlags: z.array(z.string()),
  /** Still waiting for a confirmation call past the store's target time. */
  overdue: z.boolean(),
});
export type AdminOrderListItem = z.infer<typeof adminOrderListItemSchema>;

export const adminOrderListSchema = paginatedSchema(adminOrderListItemSchema).extend({
  /** Orders waiting in each saved view, for the tabs. */
  counts: z.record(z.enum(ORDER_VIEWS), z.number().int()),
  /** Orders past the confirmation target, for the "needs confirmation" tab. */
  overdueCount: z.number().int(),
});
export type AdminOrderList = z.infer<typeof adminOrderListSchema>;

// ── Detail ─────────────────────────────────────────────────────────────────

export const ORDER_EVENT_TYPES = [
  'created',
  'status_changed',
  'note_added',
  'address_changed',
  'email_queued',
  'email_sent',
  'email_failed',
  'email_bounced',
  'correction',
] as const;

export const adminOrderEventSchema = z.object({
  id: z.uuid(),
  type: z.enum(ORDER_EVENT_TYPES),
  fromStatus: z.enum(ORDER_STATUSES).nullable(),
  toStatus: z.enum(ORDER_STATUSES).nullable(),
  actorType: z.enum(['admin', 'customer', 'system']),
  actorDisplay: z.string(),
  internalNote: z.string().nullable(),
  customerMessage: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()),
  createdAt: z.string(),
});
export type AdminOrderEvent = z.infer<typeof adminOrderEventSchema>;

export const adminOrderAddressSchema = z.object({
  fullName: z.string(),
  phoneE164: z.string(),
  region: z.string(),
  city: z.string(),
  cityId: z.uuid().nullable(),
  area: z.string(),
  line1: z.string(),
  landmark: z.string().nullable(),
  postalCode: z.string().nullable(),
});

export const adminOrderSchema = z.object({
  id: z.uuid(),
  orderNumber: z.string(),
  status: z.enum(ORDER_STATUSES),
  version: z.number().int(),
  placedAt: z.string(),
  customer: z.object({
    id: z.uuid().nullable(),
    name: z.string(),
    email: z.string(),
    phoneE164: z.string(),
    /** Earlier orders from this phone number. */
    previousOrders: z.number().int(),
    /** Cash on delivery is blocked for this phone number (or the account). */
    codBlocked: z.boolean(),
  }),
  address: adminOrderAddressSchema,
  customerNote: z.string().nullable(),
  courier: z.object({ name: z.string(), trackingNumber: z.string() }).nullable(),
  riskFlags: z.array(z.string()),
  paymentStatus: z.enum(['cod_pending', 'collected', 'refunded', 'partially_refunded']),
  delivery: z.object({
    zone: z.string().nullable(),
    etaMinDays: z.number().int().nullable(),
    etaMaxDays: z.number().int().nullable(),
  }),
  items: z.array(
    z.object({
      id: z.uuid(),
      productId: z.uuid().nullable(),
      sku: z.string(),
      title: z.string(),
      variantTitle: z.string(),
      imageUrl: z.string().nullable(),
      quantity: z.number().int(),
      unitPriceMinor: z.number().int(),
      compareAtMinor: z.number().int().nullable(),
      lineTotalMinor: z.number().int(),
      restockDecision: z.enum(RESTOCK_DECISIONS).nullable(),
    }),
  ),
  subtotalMinor: z.number().int(),
  discountMinor: z.number().int(),
  /** The promo code used, if any. */
  promoCode: z.string().nullable(),
  shippingMinor: z.number().int(),
  totalMinor: z.number().int(),
  /** Newest first. */
  timeline: z.array(adminOrderEventSchema),
  /** Moves this admin may make now (status table, permissions and return window applied). */
  nextStatuses: z.array(z.enum(ORDER_STATUSES)),
  /** The address can change until the parcel is with the courier. */
  addressEditable: z.boolean(),
  /** When the customer's return window closes (delivered orders only). */
  returnWindowEndsAt: z.string().nullable(),
});
export type AdminOrder = z.infer<typeof adminOrderSchema>;

// ── Changes ────────────────────────────────────────────────────────────────

const note = (max = 1000) => z.string().trim().max(max, `Use at most ${max} characters`);

export const orderStatusChangeSchema = z
  .object({
    to: z.enum(ORDER_STATUSES),
    /** The version the person was looking at; a stale version is refused. */
    expectedVersion: z.number().int().min(1),
    /** For staff only; required when cancelling, failing a delivery or declining a return. */
    note: note().default(''),
    /** Added to the customer's email for this status. */
    customerMessage: note(500).default(''),
    notifyCustomer: z.boolean().default(true),
    courierName: z.string().trim().max(60, 'Use at most 60 characters').optional(),
    trackingNumber: z.string().trim().max(60, 'Use at most 60 characters').optional(),
    /** When marking as returned: what happens to each item. */
    items: z
      .array(z.object({ orderItemId: z.uuid(), decision: z.enum(RESTOCK_DECISIONS) }).strict())
      .max(100)
      .optional(),
    refund: z
      .object({
        method: z.enum(REFUND_METHODS),
        reference: z
          .string()
          .trim()
          .min(2, 'Add the transaction ID or a short reference')
          .max(100, 'Use at most 100 characters'),
        amountMinor: z.number().int().min(1, 'Enter the amount refunded'),
      })
      .strict()
      .optional(),
  })
  .strict()
  .superRefine((input, ctx) => {
    if (input.to === 'shipped') {
      if (!input.courierName) {
        ctx.addIssue({ code: 'custom', path: ['courierName'], message: 'Enter the courier' });
      }
      if (!input.trackingNumber) {
        ctx.addIssue({
          code: 'custom',
          path: ['trackingNumber'],
          message: 'Enter the tracking number',
        });
      }
    }
    if (input.to === 'refunded' && !input.refund) {
      ctx.addIssue({ code: 'custom', path: ['refund'], message: 'Record how the refund was paid' });
    }
  });
export type OrderStatusChange = z.input<typeof orderStatusChangeSchema>;

/** Owner-only fix for a mistaken status: no stock or email side effects, note required. */
export const orderCorrectionSchema = z
  .object({
    to: z.enum(ORDER_STATUSES),
    expectedVersion: z.number().int().min(1),
    note: z.string().trim().min(5, 'Explain what is being corrected').max(1000),
  })
  .strict();
export type OrderCorrection = z.input<typeof orderCorrectionSchema>;

export const orderNoteSchema = z
  .object({
    note: z.string().trim().min(2, 'Write a note').max(1000, 'Use at most 1000 characters'),
  })
  .strict();
export type OrderNote = z.input<typeof orderNoteSchema>;

export const orderAddressUpdateSchema = z
  .object({
    expectedVersion: z.number().int().min(1),
    fullName: personNameSchema,
    phone: pkMobileSchema,
    cityId: z.uuid({ message: 'Choose the city' }),
    area: z.string().trim().min(2, 'Enter the area').max(120, 'Use at most 120 characters'),
    line1: z
      .string()
      .trim()
      .min(3, 'Enter the house number and street')
      .max(200, 'Use at most 200 characters'),
    landmark: z.string().trim().max(120, 'Use at most 120 characters').default(''),
    postalCode: z
      .string()
      .trim()
      .regex(/^(\d{5})?$/, 'Postal codes have 5 digits')
      .default(''),
    note: note(300).default(''),
  })
  .strict();
export type OrderAddressUpdate = z.input<typeof orderAddressUpdateSchema>;

export const orderCourierUpdateSchema = z
  .object({
    expectedVersion: z.number().int().min(1),
    courierName: z.string().trim().min(2, 'Enter the courier').max(60),
    trackingNumber: z.string().trim().min(3, 'Enter the tracking number').max(60),
  })
  .strict();
export type OrderCourierUpdate = z.input<typeof orderCourierUpdateSchema>;

/** Statuses the customer gets an email for (each can be switched off in Settings). */
export const orderEmailSettingsSchema = z
  .object(
    Object.fromEntries(ORDER_STATUSES.map((status) => [status, z.boolean()])) as Record<
      OrderStatus,
      z.ZodBoolean
    >,
  )
  .strict();
export type OrderEmailSettings = z.infer<typeof orderEmailSettingsSchema>;
