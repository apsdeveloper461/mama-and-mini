import { Inject, Injectable } from '@nestjs/common';
import {
  PRODUCT_STATUS_LABELS,
  inventoryAdjustmentSchema,
  inventoryListQuerySchema,
  pageMeta,
  type InventoryAdjustmentResult,
  type InventoryItem,
  type InventoryList,
  type InventoryMovement,
  type InventoryMovementList,
} from '@mm/contracts';
import { formatDateTimePK } from '@mm/utils';
import { and, asc, desc, eq, gte, ilike, inArray, lt, or, sql, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import { toCsv } from '../../common/csv';
import { AppError } from '../../common/errors/app-error';
import type { AppRequest } from '../../common/http/app-request';
import type { AdminPrincipal } from '../../common/security/principal';
import { DATABASE, type Database, type DbOrTx } from '../../database/database.module';
import {
  adminUsers,
  inventoryMovements,
  productImages,
  products,
  productVariants,
} from '../../database/schema';
import { AuditService } from '../audit/audit.module';
import { thumbnailUrl } from '../media/renditions';
import { OBJECT_STORAGE, type ObjectStorage } from '../media/storage';
import { StorefrontRevalidator } from '../storefront/storefront-revalidator';

export interface StockActor {
  type: 'admin' | 'customer' | 'system';
  id: string | null;
}

/** What a stock change came from, recorded on the ledger row. */
export interface StockSource {
  reason: 'initial_stock' | 'import';
  referenceType?: string;
  referenceId?: string;
}

type ListQuery = z.output<typeof inventoryListQuerySchema>;
type Adjustment = z.output<typeof inventoryAdjustmentSchema>;
type MovementRow = typeof inventoryMovements.$inferSelect;
type RequestMeta = Pick<AppRequest, 'clientIp' | 'headers' | 'id'>;

const lastMovementAt = sql<Date | null>`(
  SELECT max(${inventoryMovements.createdAt}) FROM ${inventoryMovements}
   WHERE ${inventoryMovements.variantId} = ${productVariants.id})`;

/**
 * The only writer of stock (docs/PLAN.md §7.5, §8.3). Every change updates the variant with a
 * conditional statement that can never take stock below zero, and appends a ledger row with the
 * resulting level — in one transaction.
 */
@Injectable()
export class InventoryService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
    private readonly audit: AuditService,
    private readonly revalidator: StorefrontRevalidator,
  ) {}

  /** Opening stock for a variant that was just created with zero on hand. */
  async recordInitialStock(
    tx: DbOrTx,
    variantId: string,
    quantity: number,
    actor: StockActor,
    source: StockSource = { reason: 'initial_stock' },
  ): Promise<void> {
    if (quantity <= 0) return;
    const [updated] = await tx
      .update(productVariants)
      .set({ stockOnHand: sql`${productVariants.stockOnHand} + ${quantity}` })
      .where(eq(productVariants.id, variantId))
      .returning({ stockOnHand: productVariants.stockOnHand });
    if (!updated) throw new Error(`Variant ${variantId} not found for initial stock`);
    await tx.insert(inventoryMovements).values({
      variantId,
      delta: quantity,
      reason: source.reason,
      referenceType: source.referenceType ?? null,
      referenceId: source.referenceId ?? null,
      stockAfter: updated.stockOnHand,
      actorType: actor.type,
      actorId: actor.id,
    });
  }

  /**
   * Sets stock to a counted figure from a supplier file, writing the difference to the ledger.
   * Returns the change (0 when it already matched).
   */
  async setFromImport(
    tx: DbOrTx,
    variantId: string,
    target: number,
    actor: StockActor,
    importJobId: string,
  ): Promise<number> {
    const [current] = await tx
      .select({ stockOnHand: productVariants.stockOnHand })
      .from(productVariants)
      .where(eq(productVariants.id, variantId))
      .limit(1)
      .for('update');
    if (!current) throw new Error(`Variant ${variantId} not found for import`);
    const delta = target - current.stockOnHand;
    if (delta === 0) return 0;
    await tx
      .update(productVariants)
      .set({ stockOnHand: target })
      .where(eq(productVariants.id, variantId));
    await tx.insert(inventoryMovements).values({
      variantId,
      delta,
      reason: 'import',
      referenceType: 'import_job',
      referenceId: importJobId,
      stockAfter: target,
      actorType: actor.type,
      actorId: actor.id,
    });
    return delta;
  }

  async list(query: ListQuery): Promise<InventoryList> {
    const conditions: SQL[] = [];
    if (query.q) {
      const term = query.q.replace(/[%_\\]/g, (ch) => `\\${ch}`);
      conditions.push(
        or(ilike(products.title, `%${term}%`), ilike(productVariants.sku, `${term}%`))!,
      );
    }
    if (query.stock === 'out') conditions.push(eq(productVariants.stockOnHand, 0));
    if (query.stock === 'low') {
      conditions.push(sql`${productVariants.stockOnHand} <= ${productVariants.lowStockThreshold}`);
    }
    if (query.status) conditions.push(eq(products.status, query.status));
    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const columns = {
      stock: productVariants.stockOnHand,
      sku: productVariants.sku,
      product: products.title,
    };
    const orderBy = query.sort.map(({ field, direction }) =>
      direction === 'desc' ? desc(columns[field]) : asc(columns[field]),
    );

    const [rows, counted] = await Promise.all([
      this.db
        .select({ variant: productVariants, product: products, lastMovementAt })
        .from(productVariants)
        .innerJoin(products, eq(products.id, productVariants.productId))
        .where(where)
        .orderBy(...orderBy, asc(productVariants.sku))
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize),
      this.db
        .select({ total: sql<number>`count(*)::int` })
        .from(productVariants)
        .innerJoin(products, eq(products.id, productVariants.productId))
        .where(where),
    ]);
    const thumbnails = await this.thumbnails(rows.map((row) => row.product.id));
    return {
      data: rows.map((row) =>
        this.toItem(row.variant, row.product, row.lastMovementAt, thumbnails.get(row.product.id)),
      ),
      meta: pageMeta(query.page, query.pageSize, counted[0]?.total ?? 0),
    };
  }

  async adjust(
    variantId: string,
    input: Adjustment,
    admin: AdminPrincipal,
    request: RequestMeta,
  ): Promise<InventoryAdjustmentResult> {
    const movement = await this.db.transaction(async (tx) => {
      const [updated] = await tx
        .update(productVariants)
        .set({ stockOnHand: sql`${productVariants.stockOnHand} + ${input.delta}` })
        .where(
          and(
            eq(productVariants.id, variantId),
            gte(sql`${productVariants.stockOnHand} + ${input.delta}`, 0),
            input.expectedStock === undefined
              ? undefined
              : eq(productVariants.stockOnHand, input.expectedStock),
          ),
        )
        .returning({ stockOnHand: productVariants.stockOnHand });

      if (!updated) {
        const [current] = await tx
          .select({ stockOnHand: productVariants.stockOnHand })
          .from(productVariants)
          .where(eq(productVariants.id, variantId))
          .limit(1);
        if (!current) throw AppError.notFound('Variant not found.');
        if (input.expectedStock !== undefined && current.stockOnHand !== input.expectedStock) {
          throw new AppError(
            'STALE_VERSION',
            `Stock changed to ${current.stockOnHand} while you were counting. Check and try again.`,
          );
        }
        throw new AppError(
          'CONFLICT',
          `That would take stock below zero (${current.stockOnHand} on hand).`,
        );
      }

      const [row] = await tx
        .insert(inventoryMovements)
        .values({
          variantId,
          delta: input.delta,
          reason: input.reason,
          stockAfter: updated.stockOnHand,
          note: input.note,
          actorType: 'admin',
          actorId: admin.adminId,
        })
        .returning();
      await this.audit.record(
        {
          actor: { type: 'admin', id: admin.adminId, display: admin.name },
          action: 'inventory.adjust',
          entityType: 'product_variant',
          entityId: variantId,
          changes: { reason: input.reason, delta: input.delta, stockAfter: updated.stockOnHand },
          request,
        },
        tx,
      );
      return row!;
    });
    await this.revalidator.variantsChanged([variantId]);

    return {
      item: await this.item(variantId),
      movement: this.toMovement(movement, admin.name),
    };
  }

  /** The variant's ledger, newest first, in pages. */
  async movements(
    variantId: string,
    cursor: string | undefined,
    limit: number,
  ): Promise<InventoryMovementList> {
    const [variant] = await this.db
      .select({ id: productVariants.id })
      .from(productVariants)
      .where(eq(productVariants.id, variantId))
      .limit(1);
    if (!variant) throw AppError.notFound('Variant not found.');

    // uuidv7 ids are time-ordered, so the id is a stable cursor.
    const rows = await this.db
      .select({ movement: inventoryMovements, adminName: adminUsers.name })
      .from(inventoryMovements)
      .leftJoin(
        adminUsers,
        and(
          eq(inventoryMovements.actorType, 'admin'),
          eq(adminUsers.id, inventoryMovements.actorId),
        ),
      )
      .where(
        and(
          eq(inventoryMovements.variantId, variantId),
          cursor ? lt(inventoryMovements.id, cursor) : undefined,
        ),
      )
      .orderBy(desc(inventoryMovements.id))
      .limit(limit + 1);
    const page = rows.slice(0, limit);
    return {
      data: page.map((row) => this.toMovement(row.movement, row.adminName)),
      meta: { nextCursor: rows.length > limit ? page[page.length - 1]!.movement.id : null },
    };
  }

  /** Every variant, for spreadsheets and stock counts. */
  async exportCsv(): Promise<string> {
    const rows = await this.db
      .select({ variant: productVariants, product: products, lastMovementAt })
      .from(productVariants)
      .innerJoin(products, eq(products.id, productVariants.productId))
      .orderBy(asc(products.title), asc(productVariants.position));
    return toCsv(
      [
        'SKU',
        'Product',
        'Variant',
        'Status',
        'On hand',
        'Low-stock alert at',
        'On sale',
        'Last change',
      ],
      rows.map(({ variant, product, lastMovementAt: last }) => [
        variant.sku,
        product.title,
        variant.title,
        PRODUCT_STATUS_LABELS[product.status],
        variant.stockOnHand,
        variant.lowStockThreshold,
        variant.isActive ? 'Yes' : 'No',
        last ? formatDateTimePK(last) : '',
      ]),
    );
  }

  // ── internals ────────────────────────────────────────────────────────────

  private async item(variantId: string): Promise<InventoryItem> {
    const [row] = await this.db
      .select({ variant: productVariants, product: products, lastMovementAt })
      .from(productVariants)
      .innerJoin(products, eq(products.id, productVariants.productId))
      .where(eq(productVariants.id, variantId))
      .limit(1);
    if (!row) throw AppError.notFound('Variant not found.');
    const thumbnails = await this.thumbnails([row.product.id]);
    return this.toItem(
      row.variant,
      row.product,
      row.lastMovementAt,
      thumbnails.get(row.product.id),
    );
  }

  private async thumbnails(productIds: string[]): Promise<Map<string, string>> {
    if (productIds.length === 0) return new Map();
    const rows = await this.db
      .selectDistinctOn([productImages.productId], {
        productId: productImages.productId,
        renditions: productImages.renditions,
      })
      .from(productImages)
      .where(inArray(productImages.productId, [...new Set(productIds)]))
      .orderBy(productImages.productId, asc(productImages.position), asc(productImages.createdAt));
    const map = new Map<string, string>();
    for (const row of rows) {
      const url = thumbnailUrl(this.storage, row.renditions);
      if (url) map.set(row.productId, url);
    }
    return map;
  }

  private toItem(
    variant: typeof productVariants.$inferSelect,
    product: typeof products.$inferSelect,
    last: Date | string | null,
    imageUrl: string | undefined,
  ): InventoryItem {
    return {
      variantId: variant.id,
      productId: product.id,
      productTitle: product.title,
      productStatus: product.status,
      variantTitle: variant.title,
      sku: variant.sku,
      stockOnHand: variant.stockOnHand,
      lowStockThreshold: variant.lowStockThreshold,
      isActive: variant.isActive,
      imageUrl: imageUrl ?? null,
      lastMovementAt: last ? new Date(last).toISOString() : null,
    };
  }

  private toMovement(row: MovementRow, adminName: string | null): InventoryMovement {
    return {
      id: row.id,
      delta: row.delta,
      reason: row.reason,
      stockAfter: row.stockAfter,
      note: row.note,
      actor: { type: row.actorType, name: row.actorType === 'admin' ? adminName : null },
      referenceType: row.referenceType,
      referenceId: row.referenceId,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
