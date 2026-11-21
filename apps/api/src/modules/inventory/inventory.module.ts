import { Injectable, Module } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import type { DbOrTx } from '../../database/database.module';
import { inventoryMovements, productVariants } from '../../database/schema';

export interface StockActor {
  type: 'admin' | 'customer' | 'system';
  id: string | null;
}

/**
 * The only writer of stock (docs/PLAN.md §7.5, §8.3): every change updates the variant and appends a
 * ledger row with the resulting level, in the caller's transaction.
 */
@Injectable()
export class InventoryService {
  /** Opening stock for a variant that was just created with zero on hand. */
  async recordInitialStock(
    tx: DbOrTx,
    variantId: string,
    quantity: number,
    actor: StockActor,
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
      reason: 'initial_stock',
      stockAfter: updated.stockOnHand,
      actorType: actor.type,
      actorId: actor.id,
    });
  }
}

@Module({ providers: [InventoryService], exports: [InventoryService] })
export class InventoryModule {}
