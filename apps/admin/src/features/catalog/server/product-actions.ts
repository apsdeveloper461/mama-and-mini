'use server';

import {
  imageUploadRequestSchema,
  productImageUpdateSchema,
  productInputSchema,
  type AdminProduct,
  type ImageUploadRequest,
  type ImageUploadTarget,
  type ProductImage,
  type ProductInput,
} from '@mm/contracts';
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

const imagesPath = (productId: string) =>
  `/v1/admin/products/${encodeURIComponent(productId)}/images`;

async function imageCall<T>(work: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    const data = await work();
    revalidatePath('/products');
    return { ok: true, data };
  } catch (error) {
    return failure(error);
  }
}

/** Step 1 of adding a photo: where the browser should upload it. */
export async function requestImageUpload(
  productId: string,
  input: ImageUploadRequest,
): Promise<ActionResult<ImageUploadTarget>> {
  const parsed = imageUploadRequestSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message };
  return imageCall(() =>
    adminApi<ImageUploadTarget>(`${imagesPath(productId)}/uploads`, {
      method: 'POST',
      body: parsed.data,
    }),
  );
}

/** Step 3: the API checks the uploaded file and publishes it. */
export async function addProductImage(
  productId: string,
  uploadToken: string,
  altText: string,
): Promise<ActionResult<ProductImage>> {
  return imageCall(() =>
    adminApi<ProductImage>(imagesPath(productId), {
      method: 'POST',
      body: { uploadToken, altText },
    }),
  );
}

export async function updateProductImage(
  productId: string,
  imageId: string,
  altText: string,
): Promise<ActionResult<ProductImage>> {
  const parsed = productImageUpdateSchema.safeParse({ altText });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message };
  return imageCall(() =>
    adminApi<ProductImage>(`${imagesPath(productId)}/${encodeURIComponent(imageId)}`, {
      method: 'PATCH',
      body: parsed.data,
    }),
  );
}

export async function reorderProductImages(
  productId: string,
  imageIds: string[],
): Promise<ActionResult<ProductImage[]>> {
  return imageCall(() =>
    adminApi<ProductImage[]>(`${imagesPath(productId)}/order`, {
      method: 'PUT',
      body: { imageIds },
    }),
  );
}

export async function removeProductImage(
  productId: string,
  imageId: string,
): Promise<ActionResult> {
  return imageCall(async () => {
    await adminApi(`${imagesPath(productId)}/${encodeURIComponent(imageId)}`, {
      method: 'DELETE',
    });
    return undefined;
  });
}
