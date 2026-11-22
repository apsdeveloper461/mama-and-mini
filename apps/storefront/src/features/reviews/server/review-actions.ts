'use server';

import {
  myReviewCreateSchema,
  reviewPhotoUploadRequestSchema,
  type ImageUploadTarget,
  type MyReviewCreate,
  type MyReviews,
  type ReviewPhoto,
  type ReviewPhotoUploadRequest,
  type StoreReviewPage,
} from '@mm/contracts';
import { revalidatePath } from 'next/cache';
import { call, issues, type Result } from '@/features/account/server/api-call';
import { getProductReviews } from './review-data';

/** Step 1 of adding a photo: where the browser should upload it. */
export async function startReviewPhoto(
  input: ReviewPhotoUploadRequest,
): Promise<Result<ImageUploadTarget>> {
  const parsed = reviewPhotoUploadRequestSchema.safeParse(input);
  if (!parsed.success) return issues(parsed.error.issues);
  return call<ImageUploadTarget>('/v1/me/reviews/uploads', 'POST', parsed.data);
}

/** Step 2: the API checks the uploaded photo and strips its metadata. */
export async function finishReviewPhoto(uploadToken: string): Promise<Result<ReviewPhoto>> {
  if (typeof uploadToken !== 'string' || uploadToken.length > 1_000) {
    return { ok: false, error: 'This upload is not valid. Try adding the photo again.' };
  }
  return call<ReviewPhoto>('/v1/me/reviews/photos', 'POST', { uploadToken });
}

export async function sendReview(input: MyReviewCreate): Promise<Result<MyReviews>> {
  const parsed = myReviewCreateSchema.safeParse(input);
  if (!parsed.success) return issues(parsed.error.issues);
  const result = await call<MyReviews>('/v1/me/reviews', 'POST', parsed.data);
  if (result.ok) revalidatePath('/account/reviews');
  return result;
}

/** "Show more reviews" on a product page. */
export async function moreReviews(
  productId: string,
  slug: string,
  page: number,
): Promise<StoreReviewPage['data']> {
  const valid =
    /^[0-9a-f-]{36}$/i.test(productId) &&
    /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) &&
    Number.isInteger(page) &&
    page >= 2 &&
    page <= 500;
  if (!valid) {
    return [];
  }
  return (await getProductReviews(productId, slug, page)).data;
}
