'use server';

import {
  inventoryAdjustmentSchema,
  type InventoryAdjustment,
  type InventoryAdjustmentResult,
  type InventoryMovementList,
} from '@mm/contracts';
import { revalidatePath } from 'next/cache';
import { failure, issuesToFieldErrors, type ActionResult } from '@/lib/action-result';
import { adminApi } from '@/lib/api';

const base = (variantId: string) => `/v1/admin/inventory/${encodeURIComponent(variantId)}`;

export async function adjustStock(
  variantId: string,
  input: InventoryAdjustment,
): Promise<ActionResult<InventoryAdjustmentResult>> {
  const parsed = inventoryAdjustmentSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: issuesToFieldErrors(parsed.error.issues) };
  try {
    const result = await adminApi<InventoryAdjustmentResult>(`${base(variantId)}/adjustments`, {
      method: 'POST',
      body: parsed.data,
    });
    revalidatePath('/inventory');
    revalidatePath('/products');
    return { ok: true, data: result };
  } catch (error) {
    return failure(error);
  }
}

export async function loadMovements(
  variantId: string,
  cursor?: string,
): Promise<ActionResult<InventoryMovementList>> {
  const query = new URLSearchParams({ limit: '20', ...(cursor ? { cursor } : {}) });
  try {
    return {
      ok: true,
      data: await adminApi<InventoryMovementList>(`${base(variantId)}/movements?${query}`),
    };
  } catch (error) {
    return failure(error);
  }
}
