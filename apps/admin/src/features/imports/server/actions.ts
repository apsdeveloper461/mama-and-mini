'use server';

import type {
  ImageUploadTarget,
  ImportCategoryMappings,
  ImportColumnMapping,
  ImportJob,
  ImportOutcome,
  ImportRowList,
} from '@mm/contracts';
import { revalidatePath } from 'next/cache';
import { failure, type ActionResult } from '@/lib/action-result';
import { adminApi } from '@/lib/api';

const base = '/v1/admin/imports';
const at = (id: string) => `${base}/${encodeURIComponent(id)}`;

async function call<T>(work: () => Promise<T>, revalidate?: string): Promise<ActionResult<T>> {
  try {
    const data = await work();
    if (revalidate) revalidatePath(revalidate);
    return { ok: true, data };
  } catch (error) {
    return failure(error);
  }
}

export async function requestImportUpload(size: number): Promise<ActionResult<ImageUploadTarget>> {
  return call(() =>
    adminApi<ImageUploadTarget>(`${base}/uploads`, { method: 'POST', body: { size } }),
  );
}

export async function createImport(
  uploadToken: string,
  fileName: string,
): Promise<ActionResult<ImportJob>> {
  return call(
    () => adminApi<ImportJob>(base, { method: 'POST', body: { uploadToken, fileName } }),
    '/import',
  );
}

export async function getImport(id: string): Promise<ActionResult<ImportJob>> {
  return call(() => adminApi<ImportJob>(at(id)));
}

export async function setImportColumns(
  id: string,
  columns: ImportColumnMapping['columns'],
): Promise<ActionResult<ImportJob>> {
  return call(() => adminApi<ImportJob>(`${at(id)}/columns`, { method: 'PUT', body: { columns } }));
}

export async function saveImportCategories(
  mappings: ImportCategoryMappings['mappings'],
): Promise<ActionResult> {
  return call(async () => {
    await adminApi(`${base}/category-mappings`, { method: 'PUT', body: { mappings } });
    return undefined;
  });
}

export async function validateImport(id: string): Promise<ActionResult<ImportJob>> {
  return call(() => adminApi<ImportJob>(`${at(id)}/validate`, { method: 'POST' }));
}

export async function commitImport(id: string): Promise<ActionResult<ImportJob>> {
  return call(() => adminApi<ImportJob>(`${at(id)}/commit`, { method: 'POST' }), '/products');
}

export async function loadImportRows(
  id: string,
  outcome: ImportOutcome,
  page = 1,
): Promise<ActionResult<ImportRowList>> {
  const query = new URLSearchParams({ outcome, page: String(page), pageSize: '50' });
  return call(() => adminApi<ImportRowList>(`${at(id)}/rows?${query}`));
}
