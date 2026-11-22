export const ORDER_STATUSES = [
  'pending_confirmation',
  'confirmed',
  'packed',
  'shipped',
  'delivery_failed',
  'delivered',
  'return_requested',
  'returned',
  'refunded',
  'cancelled',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Labels for staff. Customer-facing labels are friendlier (see CUSTOMER_ORDER_STATUS_LABELS). */
export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending_confirmation: 'Pending confirmation',
  confirmed: 'Confirmed',
  packed: 'Packed',
  shipped: 'Shipped',
  delivery_failed: 'Delivery failed',
  delivered: 'Delivered',
  return_requested: 'Return requested',
  returned: 'Returned',
  refunded: 'Refunded',
  cancelled: 'Cancelled',
};

export const CUSTOMER_ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending_confirmation: 'Order placed — confirming',
  confirmed: 'Confirmed',
  packed: 'Being packed',
  shipped: 'On its way',
  delivery_failed: 'Delivery attempt failed',
  delivered: 'Delivered',
  return_requested: 'Return requested',
  returned: 'Returned',
  refunded: 'Refunded',
  cancelled: 'Cancelled',
};

export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'mama';

export const ORDER_STATUS_TONES: Record<OrderStatus, StatusTone> = {
  pending_confirmation: 'warning',
  confirmed: 'info',
  packed: 'mama',
  shipped: 'success',
  delivery_failed: 'danger',
  delivered: 'success',
  return_requested: 'warning',
  returned: 'neutral',
  refunded: 'neutral',
  cancelled: 'neutral',
};

export const AGE_GROUPS = ['newborn', 'toddler', 'little_kids', 'big_kids'] as const;

export type AgeGroup = (typeof AGE_GROUPS)[number];

export const AGE_GROUP_LABELS: Record<AgeGroup, { label: string; range: string; slug: string }> = {
  newborn: { label: 'Newborn', range: '0–12 months', slug: 'newborn' },
  toddler: { label: 'Toddler', range: '1–3 years', slug: 'toddler' },
  little_kids: { label: 'Little Kids', range: '4–7 years', slug: 'little-kids' },
  big_kids: { label: 'Big Kids', range: '8–12 years', slug: 'big-kids' },
};

export const PRODUCT_STATUSES = ['draft', 'active', 'archived'] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const PRODUCT_STATUS_LABELS: Record<ProductStatus, string> = {
  draft: 'Draft',
  active: 'Live',
  archived: 'Archived',
};

export const PRODUCT_STATUS_TONES: Record<ProductStatus, StatusTone> = {
  draft: 'warning',
  active: 'success',
  archived: 'neutral',
};

/** Which sub-identity a category belongs to; drives blush/mint/cream surfaces in the storefront. */
export const AUDIENCES = ['mama', 'mini', 'home'] as const;
export type Audience = (typeof AUDIENCES)[number];

export const AUDIENCE_LABELS: Record<Audience, string> = {
  mama: 'Mama (blush)',
  mini: 'Mini (mint)',
  home: 'Home (cream)',
};
