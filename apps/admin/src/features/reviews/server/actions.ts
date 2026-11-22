'use server';

import {
  reviewApproveSchema,
  reviewRejectSchema,
  type AdminReview,
  type ReviewReject,
} from '@mm/contracts';
import { revalidatePath } from 'next/cache';
import { failure, issuesToFieldErrors, type ActionResult } from '@/lib/action-result';
import { adminApi } from '@/lib/api';

const ID = /^[0-9a-f-]{36}$/i;

async function send(id: string, path: string, body: unknown): Promise<ActionResult<AdminReview>> {
  if (!ID.test(id)) return { ok: false, error: 'Review not found.' };
  try {
    const review = await adminApi<AdminReview>(`/v1/admin/reviews/${id}/${path}`, {
      method: 'POST',
      body,
    });
    revalidatePath('/reviews');
    revalidatePath('/');
    return { ok: true, data: review };
  } catch (error) {
    return failure(error);
  }
}

export async function approveReview(id: string, publishPhotos: boolean) {
  return send(id, 'approve', reviewApproveSchema.parse({ publishPhotos }));
}

export async function rejectReview(id: string, input: ReviewReject) {
  const parsed = reviewRejectSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, fieldErrors: issuesToFieldErrors(parsed.error.issues) };
  }
  return send(id, 'reject', parsed.data);
}
