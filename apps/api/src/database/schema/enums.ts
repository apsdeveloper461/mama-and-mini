import {
  ADMIN_ROLES,
  AGE_GROUPS,
  AUDIENCES,
  ORDER_STATUSES,
  PRODUCT_STATUSES,
} from '@mm/contracts';
import { pgEnum } from 'drizzle-orm/pg-core';

export const orderStatusEnum = pgEnum('order_status', ORDER_STATUSES);
export const productStatusEnum = pgEnum('product_status', PRODUCT_STATUSES);
export const adminRoleEnum = pgEnum('admin_role', ADMIN_ROLES);
export const ageGroupEnum = pgEnum('age_group', AGE_GROUPS);
export const audienceEnum = pgEnum('audience', AUDIENCES);

export const adminStatusEnum = pgEnum('admin_status', ['invited', 'active', 'disabled']);
export const customerStatusEnum = pgEnum('customer_status', ['active', 'disabled']);
export const actorTypeEnum = pgEnum('actor_type', ['admin', 'customer', 'system']);
export const paymentStatusEnum = pgEnum('payment_status', [
  'cod_pending',
  'collected',
  'refunded',
  'partially_refunded',
]);
export const authTokenPurposeEnum = pgEnum('auth_token_purpose', [
  'customer_email_verify',
  'customer_password_reset',
  'admin_password_reset',
]);
export const inventoryReasonEnum = pgEnum('inventory_reason', [
  'initial_stock',
  'import',
  'order_placed',
  'order_cancelled',
  'return_restock',
  'manual_restock',
  'correction',
  'damage',
]);
export const orderEventTypeEnum = pgEnum('order_event_type', [
  'created',
  'status_changed',
  'note_added',
  'address_changed',
  'email_queued',
  'email_sent',
  'email_failed',
  'email_bounced',
  'correction',
]);
export const promoTypeEnum = pgEnum('promo_type', ['percentage', 'fixed', 'free_shipping']);
export const reviewStatusEnum = pgEnum('review_status', ['pending', 'approved', 'rejected']);
export const jobStatusEnum = pgEnum('job_status', ['queued', 'running', 'succeeded', 'failed']);
export const emailStatusEnum = pgEnum('email_status', [
  'queued',
  'sent',
  'delivered',
  'bounced',
  'complained',
  'failed',
]);
