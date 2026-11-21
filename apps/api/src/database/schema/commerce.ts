import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgSequence,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, id, money, tstz, updatedAt, version } from './_columns';
import { productVariants } from './catalog';
import {
  actorTypeEnum,
  inventoryReasonEnum,
  orderEventTypeEnum,
  orderStatusEnum,
  paymentStatusEnum,
  promoTypeEnum,
} from './enums';
import { customers } from './identity';
import { cities } from './shipping';

/** Append-only stock ledger (PLAN §8.3). Only the inventory module writes stock. */
export const inventoryMovements = pgTable(
  'inventory_movements',
  {
    id: id(),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => productVariants.id, { onDelete: 'restrict' }),
    delta: integer('delta').notNull(),
    reason: inventoryReasonEnum('reason').notNull(),
    referenceType: text('reference_type'),
    referenceId: uuid('reference_id'),
    stockAfter: integer('stock_after').notNull(),
    note: text('note'),
    actorType: actorTypeEnum('actor_type').notNull(),
    actorId: uuid('actor_id'),
    createdAt: createdAt(),
  },
  (t) => [
    check('inventory_delta_chk', sql`${t.delta} <> 0`),
    check('inventory_stock_after_chk', sql`${t.stockAfter} >= 0`),
    index('inventory_variant_idx').on(t.variantId, t.createdAt.desc()),
  ],
);

export const carts = pgTable(
  'carts',
  {
    id: id(),
    tokenHash: text('token_hash').notNull().unique(),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    promoCode: text('promo_code'),
    expiresAt: tstz('expires_at').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('carts_customer_idx').on(t.customerId)],
);

export const cartItems = pgTable(
  'cart_items',
  {
    id: id(),
    cartId: uuid('cart_id')
      .notNull()
      .references(() => carts.id, { onDelete: 'cascade' }),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => productVariants.id, { onDelete: 'cascade' }),
    quantity: integer('quantity').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check('cart_items_qty_chk', sql`${t.quantity} BETWEEN 1 AND 99`),
    uniqueIndex('cart_items_variant_uq').on(t.cartId, t.variantId),
  ],
);

export const promoCodes = pgTable(
  'promo_codes',
  {
    id: id(),
    code: text('code').notNull(),
    description: text('description'),
    type: promoTypeEnum('type').notNull(),
    /** Percentage points for `percentage`, paisa for `fixed`, ignored for `free_shipping`. */
    value: integer('value').notNull(),
    maxDiscountMinor: money('max_discount_minor'),
    minSubtotalMinor: money('min_subtotal_minor').notNull().default(0),
    startsAt: tstz('starts_at'),
    endsAt: tstz('ends_at'),
    maxUses: integer('max_uses'),
    usedCount: integer('used_count').notNull().default(0),
    perCustomerLimit: integer('per_customer_limit').notNull().default(1),
    firstOrderOnly: boolean('first_order_only').notNull().default(false),
    excludeSaleItems: boolean('exclude_sale_items').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    version: version(),
    createdBy: uuid('created_by'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('promo_codes_code_uq').on(sql`upper(${t.code})`),
    check('promo_value_chk', sql`${t.value} >= 0`),
    check('promo_percentage_chk', sql`${t.type} <> 'percentage' OR ${t.value} BETWEEN 1 AND 90`),
    check(
      'promo_used_chk',
      sql`${t.usedCount} >= 0 AND (${t.maxUses} IS NULL OR ${t.usedCount} <= ${t.maxUses})`,
    ),
    check(
      'promo_window_chk',
      sql`${t.startsAt} IS NULL OR ${t.endsAt} IS NULL OR ${t.endsAt} > ${t.startsAt}`,
    ),
  ],
);

export const promoTargets = pgTable(
  'promo_targets',
  {
    id: id(),
    promoId: uuid('promo_id')
      .notNull()
      .references(() => promoCodes.id, { onDelete: 'cascade' }),
    targetType: text('target_type').$type<'category' | 'product'>().notNull(),
    targetId: uuid('target_id').notNull(),
    mode: text('mode').$type<'include' | 'exclude'>().notNull(),
  },
  (t) => [
    check('promo_targets_type_chk', sql`${t.targetType} IN ('category', 'product')`),
    check('promo_targets_mode_chk', sql`${t.mode} IN ('include', 'exclude')`),
    uniqueIndex('promo_targets_uq').on(t.promoId, t.targetType, t.targetId),
  ],
);

export const orderNumberSeq = pgSequence('order_number_seq', { startWith: 10001, increment: 1 });

export type ShippingAddressSnapshot = {
  fullName: string;
  phoneE164: string;
  countryCode: string;
  region: string;
  city: string;
  area: string;
  line1: string;
  landmark: string | null;
  postalCode: string | null;
};

export const orders = pgTable(
  'orders',
  {
    id: id(),
    orderNumber: text('order_number')
      .notNull()
      .unique()
      .default(sql`'MM-' || nextval('order_number_seq')`),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    email: text('email').notNull(),
    phoneE164: text('phone_e164').notNull(),
    customerName: text('customer_name').notNull(),
    status: orderStatusEnum('status').notNull().default('pending_confirmation'),
    version: version(),
    paymentMethod: text('payment_method').notNull().default('cod'),
    paymentStatus: paymentStatusEnum('payment_status').notNull().default('cod_pending'),
    subtotalMinor: money('subtotal_minor').notNull(),
    discountMinor: money('discount_minor').notNull().default(0),
    shippingMinor: money('shipping_minor').notNull(),
    totalMinor: money('total_minor').notNull(),
    promoCodeId: uuid('promo_code_id').references(() => promoCodes.id, { onDelete: 'set null' }),
    promoSnapshot: jsonb('promo_snapshot').$type<Record<string, unknown> | null>(),
    shippingAddress: jsonb('shipping_address').$type<ShippingAddressSnapshot>().notNull(),
    cityId: uuid('city_id').references(() => cities.id, { onDelete: 'set null' }),
    zoneSnapshot: jsonb('zone_snapshot').$type<Record<string, unknown>>().notNull(),
    customerNote: text('customer_note'),
    courierName: text('courier_name'),
    trackingNumber: text('tracking_number'),
    riskFlags: text('risk_flags')
      .array()
      .notNull()
      .default(sql`'{}'`),
    idempotencyKey: text('idempotency_key').unique(),
    confirmationTokenHash: text('confirmation_token_hash'),
    searchText: text('search_text').generatedAlwaysAs(
      sql`lower(order_number || ' ' || customer_name || ' ' || phone_e164 || ' ' || email)`,
    ),
    placedAt: tstz('placed_at').notNull().defaultNow(),
    confirmedAt: tstz('confirmed_at'),
    packedAt: tstz('packed_at'),
    shippedAt: tstz('shipped_at'),
    deliveredAt: tstz('delivered_at'),
    cancelledAt: tstz('cancelled_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('orders_cod_only_chk', sql`${t.paymentMethod} = 'cod'`),
    check(
      'orders_amounts_chk',
      sql`${t.subtotalMinor} >= 0 AND ${t.discountMinor} >= 0 AND ${t.shippingMinor} >= 0 AND ${t.totalMinor} >= 0`,
    ),
    check(
      'orders_total_chk',
      sql`${t.totalMinor} = ${t.subtotalMinor} - ${t.discountMinor} + ${t.shippingMinor}`,
    ),
    index('orders_status_idx').on(t.status, t.placedAt.desc()),
    index('orders_customer_idx').on(t.customerId, t.placedAt.desc()),
    index('orders_phone_idx').on(t.phoneE164),
    index('orders_search_trgm_idx').using('gin', sql`${t.searchText} gin_trgm_ops`),
  ],
);

export const orderItems = pgTable(
  'order_items',
  {
    id: id(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    variantId: uuid('variant_id').references(() => productVariants.id, { onDelete: 'set null' }),
    productId: uuid('product_id'),
    sku: text('sku').notNull(),
    title: text('title').notNull(),
    variantTitle: text('variant_title').notNull(),
    imageKey: text('image_key'),
    unitPriceMinor: money('unit_price_minor').notNull(),
    compareAtMinor: money('compare_at_minor'),
    quantity: integer('quantity').notNull(),
    lineTotalMinor: money('line_total_minor').notNull(),
    restockDecision: text('restock_decision').$type<'restock' | 'write_off' | null>(),
    createdAt: createdAt(),
  },
  (t) => [
    check('order_items_qty_chk', sql`${t.quantity} >= 1`),
    check('order_items_line_chk', sql`${t.lineTotalMinor} = ${t.unitPriceMinor} * ${t.quantity}`),
    index('order_items_order_idx').on(t.orderId),
  ],
);

/** Immutable order timeline (PLAN §8.4): INSERT/SELECT only for the app role; a trigger blocks edits. */
export const orderEvents = pgTable(
  'order_events',
  {
    id: id(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'restrict' }),
    type: orderEventTypeEnum('type').notNull(),
    fromStatus: orderStatusEnum('from_status'),
    toStatus: orderStatusEnum('to_status'),
    actorType: actorTypeEnum('actor_type').notNull(),
    actorId: uuid('actor_id'),
    actorDisplay: text('actor_display').notNull(),
    internalNote: text('internal_note'),
    customerMessage: text('customer_message'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    requestId: text('request_id'),
    createdAt: createdAt(),
  },
  (t) => [index('order_events_order_idx').on(t.orderId, t.createdAt)],
);

export const promoRedemptions = pgTable(
  'promo_redemptions',
  {
    id: id(),
    promoId: uuid('promo_id')
      .notNull()
      .references(() => promoCodes.id, { onDelete: 'restrict' }),
    orderId: uuid('order_id')
      .notNull()
      .unique()
      .references(() => orders.id, { onDelete: 'cascade' }),
    /** "customer:<uuid>" or "phone:<e164>" — how per-customer limits are counted for guests. */
    customerKey: text('customer_key').notNull(),
    discountMinor: money('discount_minor').notNull(),
    releasedAt: tstz('released_at'),
    createdAt: createdAt(),
  },
  (t) => [index('promo_redemptions_customer_idx').on(t.promoId, t.customerKey)],
);
