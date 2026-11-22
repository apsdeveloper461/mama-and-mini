import { z } from 'zod';
import { PRODUCT_STATUSES } from './enums';
import {
  adminPageQuerySchema,
  cursorPaginatedSchema,
  paginatedSchema,
  sortSchema,
} from './pagination';

/** Inventory contracts (docs/PLAN.md §5.5 "Inventory", §8.3). Stock changes only via the ledger. */

export const INVENTORY_REASONS = [
  'initial_stock',
  'import',
  'order_placed',
  'order_cancelled',
  'return_restock',
  'manual_restock',
  'correction',
  'damage',
] as const;
export type InventoryReason = (typeof INVENTORY_REASONS)[number];

export const INVENTORY_REASON_LABELS: Record<InventoryReason, string> = {
  initial_stock: 'Opening stock',
  import: 'Imported',
  order_placed: 'Order placed',
  order_cancelled: 'Order cancelled',
  return_restock: 'Returned to stock',
  manual_restock: 'Restock',
  correction: 'Stock count',
  damage: 'Damaged or lost',
};

/** What staff can record by hand; orders and imports write their own reasons. */
export const MANUAL_ADJUSTMENT_REASONS = [
  'manual_restock',
  'return_restock',
  'damage',
  'correction',
] as const;
export type ManualAdjustmentReason = (typeof MANUAL_ADJUSTMENT_REASONS)[number];

export const inventoryAdjustmentSchema = z
  .object({
    reason: z.enum(MANUAL_ADJUSTMENT_REASONS),
    /** Units added (positive) or removed (negative). */
    delta: z
      .number()
      .int('Use whole units')
      .min(-100_000)
      .max(100_000)
      .refine((delta) => delta !== 0, 'Enter a change other than zero'),
    /**
     * The stock the person was looking at. When given, the change is refused if stock moved in the
     * meantime (an order, another person) — important for shelf counts.
     */
    expectedStock: z.number().int().min(0).optional(),
    note: z.string().trim().min(3, 'Add a short note').max(300, 'Use at most 300 characters'),
  })
  .strict()
  .superRefine((input, ctx) => {
    const adds = input.reason === 'manual_restock' || input.reason === 'return_restock';
    if (adds && input.delta < 0) {
      ctx.addIssue({ code: 'custom', path: ['delta'], message: 'A restock adds units' });
    }
    if (input.reason === 'damage' && input.delta > 0) {
      ctx.addIssue({ code: 'custom', path: ['delta'], message: 'Damage or loss removes units' });
    }
  });
export type InventoryAdjustment = z.input<typeof inventoryAdjustmentSchema>;

export const inventoryItemSchema = z.object({
  variantId: z.uuid(),
  productId: z.uuid(),
  productTitle: z.string(),
  productStatus: z.enum(PRODUCT_STATUSES),
  /** "Default" for products without options, else e.g. "1-2Y / Mint". */
  variantTitle: z.string(),
  sku: z.string(),
  stockOnHand: z.number().int(),
  lowStockThreshold: z.number().int(),
  isActive: z.boolean(),
  imageUrl: z.url().nullable(),
  lastMovementAt: z.iso.datetime().nullable(),
});
export type InventoryItem = z.infer<typeof inventoryItemSchema>;

export const INVENTORY_SORTS = ['stock', 'sku', 'product'] as const;

export const inventoryListQuerySchema = adminPageQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  stock: z.enum(['low', 'out']).optional(),
  status: z.enum(PRODUCT_STATUSES).optional(),
  sort: sortSchema(INVENTORY_SORTS, 'stock'),
});
export type InventoryListQuery = z.input<typeof inventoryListQuerySchema>;

export const inventoryListSchema = paginatedSchema(inventoryItemSchema);
export type InventoryList = z.infer<typeof inventoryListSchema>;

export const inventoryMovementSchema = z.object({
  id: z.uuid(),
  delta: z.number().int(),
  reason: z.enum(INVENTORY_REASONS),
  stockAfter: z.number().int(),
  note: z.string().nullable(),
  actor: z.object({
    type: z.enum(['admin', 'customer', 'system']),
    /** Staff name; null for customers and the system. */
    name: z.string().nullable(),
  }),
  /** What caused it, e.g. an order. */
  referenceType: z.string().nullable(),
  referenceId: z.uuid().nullable(),
  createdAt: z.iso.datetime(),
});
export type InventoryMovement = z.infer<typeof inventoryMovementSchema>;

export const inventoryMovementsQuerySchema = z.object({
  /** The last id of the previous page; newest first. */
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

export const inventoryMovementListSchema = cursorPaginatedSchema(inventoryMovementSchema);
export type InventoryMovementList = z.infer<typeof inventoryMovementListSchema>;

export const inventoryAdjustmentResultSchema = z.object({
  item: inventoryItemSchema,
  movement: inventoryMovementSchema,
});
export type InventoryAdjustmentResult = z.infer<typeof inventoryAdjustmentResultSchema>;
