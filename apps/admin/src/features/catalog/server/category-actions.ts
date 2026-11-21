'use server';

import {
  categoryCreateSchema,
  categoryMoveSchema,
  categoryUpdateSchema,
  type AdminCategory,
  type CategoryCreate,
  type CategoryMove,
  type CategoryUpdate,
} from '@mm/contracts';
import { revalidatePath } from 'next/cache';
import { failure, issuesToFieldErrors, type ActionResult } from '@/lib/action-result';
import { adminApi } from '@/lib/api';

async function run<T>(work: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    const data = await work();
    revalidatePath('/categories');
    return { ok: true, data };
  } catch (error) {
    return failure(error);
  }
}

export async function createCategory(input: CategoryCreate): Promise<ActionResult<AdminCategory>> {
  const parsed = categoryCreateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: issuesToFieldErrors(parsed.error.issues) };
  return run(() =>
    adminApi<AdminCategory>('/v1/admin/categories', { method: 'POST', body: parsed.data }),
  );
}

export async function updateCategory(
  id: string,
  input: CategoryUpdate,
): Promise<ActionResult<AdminCategory>> {
  const parsed = categoryUpdateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: issuesToFieldErrors(parsed.error.issues) };
  return run(() =>
    adminApi<AdminCategory>(`/v1/admin/categories/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: parsed.data,
    }),
  );
}

export async function moveCategory(
  id: string,
  input: CategoryMove,
): Promise<ActionResult<AdminCategory>> {
  const parsed = categoryMoveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: issuesToFieldErrors(parsed.error.issues) };
  return run(() =>
    adminApi<AdminCategory>(`/v1/admin/categories/${encodeURIComponent(id)}/move`, {
      method: 'POST',
      body: parsed.data,
    }),
  );
}

export async function deleteCategory(id: string): Promise<ActionResult> {
  return run(async () => {
    await adminApi(`/v1/admin/categories/${encodeURIComponent(id)}`, { method: 'DELETE' });
    return undefined;
  });
}
