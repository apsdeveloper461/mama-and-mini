'use server';

import { productInputSchema, type AdminProduct, type ProductInput } from '@mm/contracts';
import { revalidatePath } from 'next/cache';
import { failure, issuesToFieldErrors, type ActionResult } from '@/lib/action-result';
import { adminApi } from '@/lib/api';

/** Creates the product, or saves it when `id` and `expectedVersion` are given. */
export async function saveProduct(args: {
  id?: string;
  expectedVersion?: number;
  product: ProductInput;
}): Promise<ActionResult<AdminProduct>> {
  const parsed = productInputSchema.safeParse(args.product);
  if (!parsed.success) return { ok: false, fieldErrors: issuesToFieldErrors(parsed.error.issues) };
  try {
    const product = args.id
      ? await adminApi<AdminProduct>(`/v1/admin/products/${encodeURIComponent(args.id)}`, {
          method: 'PATCH',
          body: { expectedVersion: args.expectedVersion, product: parsed.data },
        })
      : await adminApi<AdminProduct>('/v1/admin/products', { method: 'POST', body: parsed.data });
    revalidatePath('/products');
    return { ok: true, data: product };
  } catch (error) {
    return failure(error);
  }
}

export async function changeProductStatus(
  id: string,
  action: 'publish' | 'archive' | 'restore',
  expectedVersion: number,
): Promise<ActionResult<AdminProduct>> {
  try {
    const product = await adminApi<AdminProduct>(
      `/v1/admin/products/${encodeURIComponent(id)}/${action}`,
      { method: 'POST', body: { expectedVersion } },
    );
    revalidatePath('/products');
    return { ok: true, data: product };
  } catch (error) {
    return failure(error);
  }
}
