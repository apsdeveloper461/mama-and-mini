import { z } from 'zod';
import { PRODUCT_IMAGE_MAX_BYTES, PRODUCT_IMAGE_TYPES } from './catalog-admin';
import { paginatedSchema, pageQuerySchema } from './pagination';
import { storeImageSchema } from './store';

/**
 * Verified-purchase reviews (docs/PLAN.md §5.3 item 8, §5.4, §10.6): one per delivered order item,
 * up to four photos, nothing public until staff approve it. Photos are public only with the
 * customer's consent and only after approval.
 */

export const REVIEW_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export const REVIEW_PHOTOS_MAX = 4;
export const REVIEW_PHOTO_MAX_BYTES = PRODUCT_IMAGE_MAX_BYTES;
/** Per customer, per rolling 24 hours (PLAN §10.4). */
export const REVIEWS_PER_DAY = 5;
/** What the homepage photo section needs before it appears (setting `reviews.homepage`). */
export const HOMEPAGE_PHOTO_REVIEWS_DEFAULT = 6;

export const REVIEW_STATUS_LABELS: Record<ReviewStatus, string> = {
  pending: 'Waiting for approval',
  approved: 'Published',
  rejected: 'Not published',
};

export const REVIEW_REJECT_REASONS = [
  'not_about_product',
  'personal_details',
  'offensive',
  'spam',
  'other',
] as const;
export type ReviewRejectReason = (typeof REVIEW_REJECT_REASONS)[number];

/** Shown to staff when choosing, and to the customer on their reviews page. */
export const REVIEW_REJECT_REASON_LABELS: Record<ReviewRejectReason, string> = {
  not_about_product: "It isn't about the product",
  personal_details: 'It shows personal details',
  offensive: 'It has offensive language',
  spam: 'It looks like spam or advertising',
  other: "It doesn't follow our review guidelines",
};

export const REVIEW_RATING_LABELS = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'] as const;

// ── Public ─────────────────────────────────────────────────────────────────

export const storeReviewSchema = z.object({
  id: z.uuid(),
  rating: z.number().int().min(1).max(5),
  title: z.string().nullable(),
  body: z.string(),
  /** First name only. */
  displayName: z.string(),
  displayCity: z.string().nullable(),
  /** The option bought, e.g. "Pink / 6–12 months". */
  variantTitle: z.string().nullable(),
  createdAt: z.string(),
  photos: z.array(storeImageSchema),
});
export type StoreReview = z.infer<typeof storeReviewSchema>;

export const storeReviewSummarySchema = z.object({
  count: z.number().int(),
  /** One decimal place; null with no reviews. */
  average: z.number().nullable(),
  /** How many reviews gave 5, 4, 3, 2 and 1 stars, in that order. */
  distribution: z.array(z.number().int()).length(5),
  photoCount: z.number().int(),
});
export type StoreReviewSummary = z.infer<typeof storeReviewSummarySchema>;

export const storeReviewsQuerySchema = pageQuerySchema(6);

export const storeReviewPageSchema = paginatedSchema(storeReviewSchema).extend({
  summary: storeReviewSummarySchema,
});
export type StoreReviewPage = z.infer<typeof storeReviewPageSchema>;

/** The homepage section: empty until enough approved photo reviews exist. */
export const storeFeaturedReviewsSchema = z.object({
  data: z.array(
    storeReviewSchema.extend({
      product: z.object({ title: z.string(), slug: z.string() }),
    }),
  ),
});
export type StoreFeaturedReviews = z.infer<typeof storeFeaturedReviewsSchema>;

// ── Customer ───────────────────────────────────────────────────────────────

export const myReviewableItemSchema = z.object({
  orderItemId: z.uuid(),
  orderNumber: z.string(),
  deliveredAt: z.string(),
  title: z.string(),
  variantTitle: z.string().nullable(),
  imageUrl: z.string().nullable(),
});
export type MyReviewableItem = z.infer<typeof myReviewableItemSchema>;

export const myReviewSchema = z.object({
  id: z.uuid(),
  orderNumber: z.string(),
  title: z.string(),
  variantTitle: z.string().nullable(),
  imageUrl: z.string().nullable(),
  /** The product page, while the product is on sale. */
  productSlug: z.string().nullable(),
  rating: z.number().int(),
  reviewTitle: z.string().nullable(),
  body: z.string(),
  status: z.enum(REVIEW_STATUSES),
  /** Why it wasn't published, in words the customer can read. */
  rejectionReason: z.string().nullable(),
  photoCount: z.number().int(),
  createdAt: z.string(),
});
export type MyReview = z.infer<typeof myReviewSchema>;

export const myReviewsSchema = z.object({
  toReview: z.array(myReviewableItemSchema),
  written: z.array(myReviewSchema),
  /** Reviews the customer can still send today. */
  remainingToday: z.number().int(),
});
export type MyReviews = z.infer<typeof myReviewsSchema>;

export const reviewPhotoUploadRequestSchema = z
  .object({
    contentType: z.enum(PRODUCT_IMAGE_TYPES, { error: 'Use a JPEG, PNG or WebP photo' }),
    size: z.number().int().positive().max(REVIEW_PHOTO_MAX_BYTES, 'Photos can be up to 10 MB'),
  })
  .strict();
export type ReviewPhotoUploadRequest = z.infer<typeof reviewPhotoUploadRequestSchema>;

export const reviewPhotoFinishSchema = z
  .object({ uploadToken: z.string().min(20).max(1_000) })
  .strict();

/** A checked, re-encoded photo waiting to be attached to a review. */
export const reviewPhotoSchema = z.object({
  photoToken: z.string(),
  width: z.number().int(),
  height: z.number().int(),
});
export type ReviewPhoto = z.infer<typeof reviewPhotoSchema>;

export const myReviewCreateSchema = z
  .object({
    orderItemId: z.uuid({ error: 'Choose what you are reviewing' }),
    rating: z.coerce
      .number({ error: 'Choose a star rating' })
      .int()
      .min(1, 'Choose a star rating')
      .max(5, 'Choose a star rating'),
    // Optional headline: "" and null both mean none. Null is accepted too because the storefront
    // checks the form with this schema and then sends the parsed result on.
    title: z
      .string()
      .trim()
      .max(80, 'Use at most 80 characters')
      .nullable()
      .default(null)
      .transform((value) => value || null),
    body: z
      .string()
      .trim()
      .min(5, 'Tell us a little about it (at least 5 characters)')
      .max(2_000, 'Use at most 2,000 characters'),
    photoTokens: z
      .array(z.string().min(20).max(2_000))
      .max(REVIEW_PHOTOS_MAX, `Add up to ${REVIEW_PHOTOS_MAX} photos`)
      .default([]),
    photoConsent: z.boolean().default(false),
  })
  .strict()
  .refine((value) => value.photoTokens.length === 0 || value.photoConsent, {
    path: ['photoConsent'],
    message: 'Tick the box to let us show your photos, or remove them',
  });
export type MyReviewCreate = z.input<typeof myReviewCreateSchema>;

// ── Admin ──────────────────────────────────────────────────────────────────

export const adminReviewListQuerySchema = pageQuerySchema(20).extend({
  status: z.enum(REVIEW_STATUSES).default('pending'),
});
export type AdminReviewListQuery = z.input<typeof adminReviewListQuerySchema>;

export const adminReviewSchema = z.object({
  id: z.uuid(),
  status: z.enum(REVIEW_STATUSES),
  rating: z.number().int(),
  title: z.string().nullable(),
  body: z.string(),
  displayName: z.string(),
  displayCity: z.string().nullable(),
  photoConsent: z.boolean(),
  createdAt: z.string(),
  moderatedAt: z.string().nullable(),
  moderatedBy: z.string().nullable(),
  rejectionReason: z.enum(REVIEW_REJECT_REASONS).nullable(),
  product: z.object({
    id: z.uuid(),
    title: z.string(),
    slug: z.string(),
    imageUrl: z.string().nullable(),
  }),
  variantTitle: z.string().nullable(),
  orderNumber: z.string(),
  customer: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  /** Unpublished photos are private: the admin app fetches them through the API. */
  photos: z.array(z.object({ id: z.uuid(), width: z.number().int(), height: z.number().int() })),
});
export type AdminReview = z.infer<typeof adminReviewSchema>;

export const adminReviewListSchema = paginatedSchema(adminReviewSchema).extend({
  counts: z.object({
    pending: z.number().int(),
    approved: z.number().int(),
    rejected: z.number().int(),
  }),
});
export type AdminReviewList = z.infer<typeof adminReviewListSchema>;

export const reviewApproveSchema = z
  .object({
    /** False publishes the words only and deletes the photos. */
    publishPhotos: z.boolean().default(true),
  })
  .strict();
export type ReviewApprove = z.input<typeof reviewApproveSchema>;

export const reviewRejectSchema = z
  .object({
    reason: z.enum(REVIEW_REJECT_REASONS, { error: 'Choose a reason' }),
    note: z.string().trim().max(300, 'Use at most 300 characters').default(''),
  })
  .strict();
export type ReviewReject = z.input<typeof reviewRejectSchema>;
