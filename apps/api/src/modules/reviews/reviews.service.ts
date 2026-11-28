import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  REVIEW_PHOTO_MAX_BYTES,
  REVIEW_REJECT_REASON_LABELS,
  REVIEWS_PER_DAY,
  adminReviewListQuerySchema,
  myReviewCreateSchema,
  pageMeta,
  reviewApproveSchema,
  reviewRejectSchema,
  storeReviewsQuerySchema,
  type AdminReview,
  type AdminReviewList,
  type MyReviews,
  type ReviewPhoto,
  type ReviewPhotoUploadRequest,
  type ReviewRejectReason,
  type ReviewStatus,
  type StoreFeaturedReviews,
  type StoreReview,
  type StoreReviewPage,
  type StoreReviewSummary,
} from '@mm/contracts';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { z } from 'zod';
import { AppError } from '../../common/errors/app-error';
import type { AppRequest } from '../../common/http/app-request';
import type { AdminPrincipal } from '../../common/security/principal';
import { AppConfig } from '../../config/app-config';
import { DATABASE, type Database, type DbOrTx } from '../../database/database.module';
import { uuidv7 } from '../../database/ids';
import {
  adminUsers,
  customers,
  orderItems,
  orders,
  products,
  reviewPhotos,
  reviews,
  type ImageRendition,
} from '../../database/schema';
import { AuditService } from '../audit/audit.module';
import { fieldProblem } from '../catalog/catalog-errors';
import { toStoreImage } from '../catalog/store-cards';
import { ImageRejectedError, processImage } from '../media/image-processing';
import { signClaim, verifyClaim } from '../media/signed-claims';
import {
  IMMUTABLE_CACHE,
  MEDIA_BUCKET,
  OBJECT_STORAGE,
  ORIGINALS_BUCKET,
  ObjectNotFoundError,
  ObjectTooLargeError,
  type ObjectStorage,
} from '../media/storage';
import { SettingsService } from '../settings/settings.module';
import { StorefrontRevalidator } from '../storefront/storefront-revalidator';

type StoreQuery = z.output<typeof storeReviewsQuerySchema>;
type AdminQuery = z.output<typeof adminReviewListQuerySchema>;
type CreateInput = z.output<typeof myReviewCreateSchema>;
type ApproveInput = z.output<typeof reviewApproveSchema>;
type RejectInput = z.output<typeof reviewRejectSchema>;
type RequestMeta = Pick<AppRequest, 'clientIp' | 'headers' | 'id'>;
type ReviewRow = typeof reviews.$inferSelect;
type PhotoRow = typeof reviewPhotos.$inferSelect;

const UPLOAD_TTL_MS = 15 * 60 * 1000;
/** A checked photo can wait this long for the review to be sent. */
const PHOTO_TTL_MS = 6 * 60 * 60 * 1000;
/** Review photos are shown small; there's no need for the 1440 rendition. */
const MAX_REVIEW_WIDTH = 960;
const FEATURED_LIMIT = 12;

/** Single-option products are named "Default"; there is nothing to show for them. */
const optionName = (title: string | null | undefined) =>
  title && title !== 'Default' ? title : null;
const EXTENSIONS: Record<ReviewPhotoUploadRequest['contentType'], string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

interface UploadClaim {
  customerId: string;
  key: string;
  exp: number;
}

interface PhotoClaim {
  customerId: string;
  /** The private original. */
  key: string;
  /** Re-encoded renditions, still in the private bucket. */
  renditions: ImageRendition[];
  width: number;
  height: number;
  exp: number;
}

/**
 * Verified-purchase reviews (docs/PLAN.md §5.3, §5.4, §10.6). A customer reviews an item only after
 * its order was delivered, once per item. Photos are checked and re-encoded (metadata stripped) when
 * attached and stay in private storage; approval copies them to public storage, and only with the
 * customer's consent. Rejecting deletes them.
 */
@Injectable()
export class ReviewsService {
  private readonly logger = new Logger('Reviews');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
    private readonly config: AppConfig,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly revalidator: StorefrontRevalidator,
  ) {}

  // ── Public ───────────────────────────────────────────────────────────────

  async forProduct(productId: string, query: StoreQuery): Promise<StoreReviewPage> {
    const where = and(eq(reviews.productId, productId), eq(reviews.status, 'approved'));
    const [rows, summary] = await Promise.all([
      this.db
        .select()
        .from(reviews)
        .where(where)
        .orderBy(desc(reviews.createdAt))
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize),
      this.summary(productId),
    ]);
    const [product] = await this.db
      .select({ title: products.title })
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);
    const views = await this.storeViews(rows, () => product?.title ?? 'this product');
    return {
      data: views,
      meta: pageMeta(query.page, query.pageSize, summary.count),
      summary,
    };
  }

  /** Newest approved photo reviews, once there are enough of them (PLAN §2.4 C8). */
  async featured(): Promise<StoreFeaturedReviews> {
    const { minApprovedPhotoReviews } = await this.settings.get('reviews.homepage');
    const withPhotos = and(
      eq(reviews.status, 'approved'),
      eq(products.status, 'active'),
      sql`EXISTS (SELECT 1 FROM review_photos rp WHERE rp.review_id = ${reviews.id})`,
    );
    const [{ total }] = (await this.db
      .select({ total: count() })
      .from(reviews)
      .innerJoin(products, eq(products.id, reviews.productId))
      .where(withPhotos)) as [{ total: number }];
    if (total < minApprovedPhotoReviews) return { data: [] };

    const rows = await this.db
      .select({ review: reviews, title: products.title, slug: products.slug })
      .from(reviews)
      .innerJoin(products, eq(products.id, reviews.productId))
      .where(withPhotos)
      .orderBy(desc(reviews.moderatedAt))
      .limit(FEATURED_LIMIT);
    const byId = new Map(rows.map((row) => [row.review.id, row]));
    const views = await this.storeViews(
      rows.map((row) => row.review),
      (review) => byId.get(review.id)!.title,
    );
    return {
      data: views.map((view) => {
        const row = byId.get(view.id)!;
        return { ...view, product: { title: row.title, slug: row.slug } };
      }),
    };
  }

  // ── Customer ─────────────────────────────────────────────────────────────

  async mine(customerId: string): Promise<MyReviews> {
    const [items, written, todayCount] = await Promise.all([
      this.db
        .select({
          orderItemId: orderItems.id,
          orderNumber: orders.orderNumber,
          deliveredAt: orders.deliveredAt,
          title: orderItems.title,
          variantTitle: orderItems.variantTitle,
          imageKey: orderItems.imageKey,
        })
        .from(orderItems)
        .innerJoin(orders, eq(orders.id, orderItems.orderId))
        .innerJoin(products, eq(products.id, orderItems.productId))
        .leftJoin(reviews, eq(reviews.orderItemId, orderItems.id))
        .where(
          and(
            eq(orders.customerId, customerId),
            isNotNull(orders.deliveredAt),
            isNull(reviews.id),
            eq(products.status, 'active'),
          ),
        )
        .orderBy(desc(orders.deliveredAt), asc(orderItems.createdAt)),
      this.db
        .select({
          review: reviews,
          orderNumber: orders.orderNumber,
          title: orderItems.title,
          variantTitle: orderItems.variantTitle,
          imageKey: orderItems.imageKey,
          productSlug: products.slug,
          productStatus: products.status,
          photoCount: sql<number>`(SELECT count(*)::int FROM review_photos rp WHERE rp.review_id = ${reviews.id})`,
        })
        .from(reviews)
        .innerJoin(orderItems, eq(orderItems.id, reviews.orderItemId))
        .innerJoin(orders, eq(orders.id, orderItems.orderId))
        .innerJoin(products, eq(products.id, reviews.productId))
        .where(eq(reviews.customerId, customerId))
        .orderBy(desc(reviews.createdAt)),
      this.sentToday(customerId),
    ]);
    const image = (key: string | null) => (key ? this.storage.publicUrl(MEDIA_BUCKET, key) : null);
    return {
      toReview: items.map((item) => ({
        orderItemId: item.orderItemId,
        orderNumber: item.orderNumber,
        deliveredAt: item.deliveredAt!.toISOString(),
        title: item.title,
        variantTitle: optionName(item.variantTitle),
        imageUrl: image(item.imageKey),
      })),
      written: written.map((row) => ({
        id: row.review.id,
        orderNumber: row.orderNumber,
        title: row.title,
        variantTitle: optionName(row.variantTitle),
        imageUrl: image(row.imageKey),
        productSlug: row.productStatus === 'active' ? row.productSlug : null,
        rating: row.review.rating,
        reviewTitle: row.review.title,
        body: row.review.body,
        status: row.review.status,
        rejectionReason:
          row.review.status === 'rejected' && row.review.rejectionReason
            ? (REVIEW_REJECT_REASON_LABELS[row.review.rejectionReason as ReviewRejectReason] ??
              null)
            : null,
        photoCount: row.photoCount,
        createdAt: row.review.createdAt.toISOString(),
      })),
      remainingToday: Math.max(0, REVIEWS_PER_DAY - todayCount),
    };
  }

  async createPhotoUpload(customerId: string, input: ReviewPhotoUploadRequest) {
    const key = `reviews/originals/${customerId}/${uuidv7()}.${EXTENSIONS[input.contentType]}`;
    const target = await this.storage.createUploadTarget(
      ORIGINALS_BUCKET,
      key,
      input.contentType,
      input.size,
    );
    const exp = Date.now() + UPLOAD_TTL_MS;
    return {
      uploadUrl: target.url,
      method: target.method,
      headers: target.headers,
      uploadToken: signClaim<UploadClaim>(this.secret, 'review-upload', { customerId, key, exp }),
      expiresAt: new Date(exp).toISOString(),
    };
  }

  /** Checks an uploaded photo and re-encodes it, still privately; returns a token to attach it. */
  async finishPhoto(customerId: string, uploadToken: string): Promise<ReviewPhoto> {
    const claim = this.claim<UploadClaim>('review-upload', 'file', customerId, uploadToken, {
      invalid: 'This upload is not valid. Try adding the photo again.',
      expired: 'This upload expired. Try adding the photo again.',
    });

    let original: Buffer;
    try {
      original = await this.storage.download(ORIGINALS_BUCKET, claim.key, REVIEW_PHOTO_MAX_BYTES);
    } catch (error) {
      if (error instanceof ObjectNotFoundError) {
        throw new AppError(
          'VALIDATION_FAILED',
          "We didn't receive the photo. Try adding it again.",
        );
      }
      if (error instanceof ObjectTooLargeError) {
        await this.removeQuietly(ORIGINALS_BUCKET, [claim.key]);
        throw new AppError('PAYLOAD_TOO_LARGE', 'Photos can be up to 10 MB.');
      }
      throw error;
    }

    let processed;
    try {
      processed = await processImage(original);
    } catch (error) {
      if (!(error instanceof ImageRejectedError)) throw error;
      await this.removeQuietly(ORIGINALS_BUCKET, [claim.key]);
      throw new AppError('VALIDATION_FAILED', error.message, {
        errors: [{ path: 'file', code: 'invalid_image', message: error.message }],
      });
    }

    // A new name for every attached photo, even the same picture twice: each review's files are
    // deleted on their own when it is moderated, without touching another review's.
    const name = `${processed.hash}-${uuidv7()}`;
    const renditions: ImageRendition[] = [];
    for (const rendition of processed.renditions) {
      if (rendition.width > MAX_REVIEW_WIDTH) continue;
      const key = `reviews/pending/${customerId}/${name}-${rendition.width}.webp`;
      await this.storage.upload(ORIGINALS_BUCKET, key, rendition.data, {
        contentType: 'image/webp',
        cacheControl: 'private, no-store',
      });
      renditions.push({ width: rendition.width, key, format: 'webp' });
    }
    const claimOut: PhotoClaim = {
      customerId,
      key: claim.key,
      renditions,
      width: processed.width,
      height: processed.height,
      exp: Date.now() + PHOTO_TTL_MS,
    };
    return {
      photoToken: signClaim(this.secret, 'review-photo', claimOut),
      width: processed.width,
      height: processed.height,
    };
  }

  async create(customerId: string, input: CreateInput, request: RequestMeta): Promise<MyReviews> {
    if ((await this.sentToday(customerId)) >= REVIEWS_PER_DAY) {
      throw new AppError(
        'RATE_LIMITED',
        `You can send ${REVIEWS_PER_DAY} reviews a day. Please send the rest tomorrow.`,
      );
    }
    const photos = input.photoTokens.map((token) => this.photoClaim(customerId, token));
    if (new Set(photos.map((photo) => photo.key)).size !== photos.length) {
      throw fieldProblem('VALIDATION_FAILED', 'photoTokens', 'The same photo was added twice.');
    }

    const [item] = await this.db
      .select({
        id: orderItems.id,
        productId: products.id,
        productStatus: products.status,
        deliveredAt: orders.deliveredAt,
        customerName: orders.customerName,
        address: orders.shippingAddress,
      })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .leftJoin(products, eq(products.id, orderItems.productId))
      .where(and(eq(orderItems.id, input.orderItemId), eq(orders.customerId, customerId)))
      .limit(1);
    // Someone else's item looks exactly like one that doesn't exist.
    if (!item) throw AppError.notFound('We could not find this item in your orders.');
    if (!item.deliveredAt) {
      throw new AppError('CONFLICT', 'You can review this once your order has been delivered.');
    }
    if (!item.productId || item.productStatus !== 'active') {
      throw new AppError('CONFLICT', 'This product is no longer on sale, so it can’t be reviewed.');
    }

    const [customer] = await this.db
      .select({ name: customers.name })
      .from(customers)
      .where(eq(customers.id, customerId))
      .limit(1);
    const name = (customer?.name ?? item.customerName).trim();

    try {
      await this.db.transaction(async (tx) => {
        const [review] = await tx
          .insert(reviews)
          .values({
            productId: item.productId!,
            customerId,
            orderItemId: item.id,
            displayName: name.split(/\s+/)[0] || 'Customer',
            displayCity: item.address.city || null,
            rating: input.rating,
            title: input.title,
            body: input.body,
            photoConsent: photos.length > 0 && input.photoConsent,
          })
          .returning({ id: reviews.id });
        if (photos.length > 0) {
          await tx.insert(reviewPhotos).values(
            photos.map((photo, position) => ({
              reviewId: review!.id,
              storageKey: photo.key,
              renditions: photo.renditions,
              width: photo.width,
              height: photo.height,
              position,
            })),
          );
        }
        await this.audit.record(
          {
            actor: { type: 'customer', id: customerId, display: name },
            action: 'review.create',
            entityType: 'review',
            entityId: review!.id,
            changes: { productId: item.productId, rating: input.rating, photos: photos.length },
            request,
          },
          tx,
        );
      });
    } catch (error) {
      const cause = (error as { cause?: { code?: string } } | null)?.cause;
      if (cause?.code === '23505') {
        throw new AppError('CONFLICT', 'You have already reviewed this item.');
      }
      throw error;
    }
    return this.mine(customerId);
  }

  // ── Admin ────────────────────────────────────────────────────────────────

  async list(query: AdminQuery): Promise<AdminReviewList> {
    const where = eq(reviews.status, query.status);
    const [rows, totals] = await Promise.all([
      this.adminRows(where)
        .orderBy(query.status === 'pending' ? asc(reviews.createdAt) : desc(reviews.moderatedAt))
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize),
      this.db
        .select({ status: reviews.status, total: count() })
        .from(reviews)
        .groupBy(reviews.status),
    ]);
    const counts = { pending: 0, approved: 0, rejected: 0 };
    for (const row of totals) counts[row.status] = row.total;
    return {
      data: await this.adminViews(rows),
      meta: pageMeta(query.page, query.pageSize, counts[query.status]),
      counts,
    };
  }

  async get(id: string): Promise<AdminReview> {
    const rows = await this.adminRows(eq(reviews.id, id)).limit(1);
    if (rows.length === 0) throw AppError.notFound('Review not found.');
    return (await this.adminViews(rows))[0]!;
  }

  /** The bytes of one photo (published or not), for the moderation screen. */
  async photo(reviewId: string, photoId: string): Promise<Buffer> {
    const [row] = await this.db
      .select()
      .from(reviewPhotos)
      .where(and(eq(reviewPhotos.id, photoId), eq(reviewPhotos.reviewId, reviewId)))
      .limit(1);
    if (!row) throw AppError.notFound('Photo not found.');
    const renditions = [...row.renditions].sort((a, b) => a.width - b.width);
    const pick = renditions.find((r) => r.width >= 640) ?? renditions[renditions.length - 1];
    if (!pick) throw AppError.notFound('Photo not found.');
    const bucket = row.publicKey ? MEDIA_BUCKET : ORIGINALS_BUCKET;
    try {
      return await this.storage.download(bucket, pick.key, REVIEW_PHOTO_MAX_BYTES);
    } catch (error) {
      if (error instanceof ObjectNotFoundError) throw AppError.notFound('Photo not found.');
      throw error;
    }
  }

  async approve(
    id: string,
    input: ApproveInput,
    admin: AdminPrincipal,
    request: RequestMeta,
  ): Promise<AdminReview> {
    const review = await this.require(id);
    if (review.status !== 'pending') {
      throw new AppError(
        'INVALID_STATUS_TRANSITION',
        'Only reviews waiting for approval can be approved.',
      );
    }
    const photos = await this.photosOf([id]);
    const publish = input.publishPhotos && review.photoConsent;

    // Copy first, then flip the status: a failed copy leaves the review pending, not half-public.
    const published = new Map<string, ImageRendition[]>();
    if (publish) {
      for (const photo of photos) {
        if (photo.publicKey) continue;
        const renditions: ImageRendition[] = [];
        for (const rendition of photo.renditions) {
          const data = await this.storage.download(
            ORIGINALS_BUCKET,
            rendition.key,
            REVIEW_PHOTO_MAX_BYTES,
          );
          const key = rendition.key.replace(/^reviews\/pending\/[^/]+\//, `reviews/${id}/`);
          await this.storage.upload(MEDIA_BUCKET, key, data, {
            contentType: 'image/webp',
            cacheControl: IMMUTABLE_CACHE,
          });
          renditions.push({ ...rendition, key });
        }
        published.set(photo.id, renditions);
      }
    }

    await this.db.transaction(async (tx) => {
      const [updated] = await tx
        .update(reviews)
        .set({
          status: 'approved',
          moderatedBy: admin.adminId,
          moderatedAt: new Date(),
          rejectionReason: null,
          updatedAt: new Date(),
        })
        .where(and(eq(reviews.id, id), eq(reviews.status, 'pending')))
        .returning({ id: reviews.id });
      if (!updated) {
        throw new AppError(
          'STALE_VERSION',
          'Someone else moderated this review just now. Refresh to see it.',
        );
      }
      if (publish) {
        for (const [photoId, renditions] of published) {
          const largest = [...renditions].sort((a, b) => b.width - a.width)[0]!;
          await tx
            .update(reviewPhotos)
            .set({ renditions, publicKey: largest.key })
            .where(eq(reviewPhotos.id, photoId));
        }
      } else if (photos.length > 0) {
        await tx.delete(reviewPhotos).where(eq(reviewPhotos.reviewId, id));
      }
      await this.record(tx, admin, request, 'review.approve', id, {
        productId: review.productId,
        photosPublished: publish ? photos.length : 0,
        photosRemoved: publish ? 0 : photos.length,
      });
    });

    // The private copies are no longer needed either way.
    await this.removeQuietly(
      ORIGINALS_BUCKET,
      photos.flatMap((photo) => [
        photo.storageKey,
        ...(photo.publicKey ? [] : photo.renditions.map((r) => r.key)),
      ]),
    );
    await this.revalidator.productsChanged([review.productId]);
    return this.get(id);
  }

  /** Rejects a waiting review, or takes a published one down. Its photos are deleted. */
  async reject(
    id: string,
    input: RejectInput,
    admin: AdminPrincipal,
    request: RequestMeta,
  ): Promise<AdminReview> {
    const review = await this.require(id);
    if (review.status === 'rejected') {
      throw new AppError('INVALID_STATUS_TRANSITION', 'This review is already unpublished.');
    }
    const photos = await this.photosOf([id]);
    await this.db.transaction(async (tx) => {
      const [updated] = await tx
        .update(reviews)
        .set({
          status: 'rejected',
          moderatedBy: admin.adminId,
          moderatedAt: new Date(),
          rejectionReason: input.reason,
          updatedAt: new Date(),
        })
        .where(and(eq(reviews.id, id), eq(reviews.status, review.status)))
        .returning({ id: reviews.id });
      if (!updated) {
        throw new AppError(
          'STALE_VERSION',
          'Someone else moderated this review just now. Refresh to see it.',
        );
      }
      if (photos.length > 0) await tx.delete(reviewPhotos).where(eq(reviewPhotos.reviewId, id));
      await this.record(
        tx,
        admin,
        request,
        review.status === 'approved' ? 'review.unpublish' : 'review.reject',
        id,
        {
          productId: review.productId,
          reason: input.reason,
          note: input.note || undefined,
          photosRemoved: photos.length,
        },
      );
    });
    await Promise.all([
      this.removeQuietly(
        MEDIA_BUCKET,
        photos.filter((p) => p.publicKey).flatMap((p) => p.renditions.map((r) => r.key)),
      ),
      this.removeQuietly(
        ORIGINALS_BUCKET,
        photos.flatMap((p) => [
          p.storageKey,
          ...(p.publicKey ? [] : p.renditions.map((r) => r.key)),
        ]),
      ),
    ]);
    if (review.status === 'approved') await this.revalidator.productsChanged([review.productId]);
    return this.get(id);
  }

  // ── internals ────────────────────────────────────────────────────────────

  private get secret() {
    return this.config.env.OTP_HMAC_SECRET;
  }

  private photoClaim(customerId: string, token: string): PhotoClaim {
    return this.claim<PhotoClaim>('review-photo', 'photoTokens', customerId, token, {
      invalid: 'One of the photos is not valid. Remove it and add it again.',
      expired: 'One of the photos waited too long. Remove it and add it again.',
    });
  }

  /**
   * A bad or expired photo token is a problem with the form, not with the sign-in: reported as a
   * field error (400), never as TOKEN_INVALID (401), which the storefront treats as signed out.
   */
  private claim<T extends { customerId: string; exp: number }>(
    purpose: string,
    path: string,
    customerId: string,
    token: string,
    messages: { invalid: string; expired: string },
  ): T {
    let claim: T;
    try {
      claim = verifyClaim<T>(this.secret, purpose, token, messages);
    } catch (error) {
      if (error instanceof AppError) throw fieldProblem('VALIDATION_FAILED', path, error.message);
      throw error;
    }
    if (claim.customerId !== customerId) {
      throw fieldProblem('VALIDATION_FAILED', path, messages.invalid);
    }
    return claim;
  }

  private async sentToday(customerId: string): Promise<number> {
    const [row] = await this.db
      .select({ total: count() })
      .from(reviews)
      .where(
        and(
          eq(reviews.customerId, customerId),
          gt(reviews.createdAt, sql`now() - interval '24 hours'`),
        ),
      );
    return row?.total ?? 0;
  }

  private async summary(productId: string): Promise<StoreReviewSummary> {
    const rows = await this.db
      .select({ rating: reviews.rating, total: count() })
      .from(reviews)
      .where(and(eq(reviews.productId, productId), eq(reviews.status, 'approved')))
      .groupBy(reviews.rating);
    const [photos] = await this.db
      .select({ total: count() })
      .from(reviewPhotos)
      .innerJoin(reviews, eq(reviews.id, reviewPhotos.reviewId))
      .where(and(eq(reviews.productId, productId), eq(reviews.status, 'approved')));
    const distribution = [5, 4, 3, 2, 1].map(
      (stars) => rows.find((row) => row.rating === stars)?.total ?? 0,
    );
    const total = distribution.reduce((sum, n) => sum + n, 0);
    const points = rows.reduce((sum, row) => sum + row.rating * row.total, 0);
    return {
      count: total,
      average: total === 0 ? null : Math.round((points / total) * 10) / 10,
      distribution,
      photoCount: photos?.total ?? 0,
    };
  }

  private async storeViews(
    rows: ReviewRow[],
    productTitle: (review: ReviewRow) => string,
  ): Promise<StoreReview[]> {
    if (rows.length === 0) return [];
    const [photos, variants] = await Promise.all([
      this.photosOf(rows.map((row) => row.id)),
      this.db
        .select({ id: orderItems.id, variantTitle: orderItems.variantTitle })
        .from(orderItems)
        .where(
          inArray(
            orderItems.id,
            rows.map((row) => row.orderItemId),
          ),
        ),
    ]);
    const publicUrl = (key: string) => this.storage.publicUrl(MEDIA_BUCKET, key);
    return rows.map((row) => ({
      id: row.id,
      rating: row.rating,
      title: row.title,
      body: row.body,
      displayName: row.displayName,
      displayCity: row.displayCity,
      variantTitle: optionName(variants.find((v) => v.id === row.orderItemId)?.variantTitle),
      createdAt: row.createdAt.toISOString(),
      photos: photos
        .filter((photo) => photo.reviewId === row.id && photo.publicKey)
        .flatMap((photo, index) => {
          const image = toStoreImage(
            {
              altText: `Customer photo ${index + 1} of ${productTitle(row)}, from ${row.displayName}`,
              width: photo.width,
              height: photo.height,
              renditions: photo.renditions,
            },
            publicUrl,
          );
          return image ? [image] : [];
        }),
    }));
  }

  private adminRows(where: SQL) {
    return this.db
      .select({
        review: reviews,
        productTitle: products.title,
        productSlug: products.slug,
        imageKey: orderItems.imageKey,
        variantTitle: orderItems.variantTitle,
        orderNumber: orders.orderNumber,
        customerName: customers.name,
        moderatorName: adminUsers.name,
      })
      .from(reviews)
      .innerJoin(products, eq(products.id, reviews.productId))
      .innerJoin(orderItems, eq(orderItems.id, reviews.orderItemId))
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .leftJoin(customers, eq(customers.id, reviews.customerId))
      .leftJoin(adminUsers, eq(adminUsers.id, reviews.moderatedBy))
      .where(where)
      .$dynamic();
  }

  private async adminViews(
    rows: Awaited<ReturnType<ReviewsService['adminRows']>>,
  ): Promise<AdminReview[]> {
    const photos = await this.photosOf(rows.map((row) => row.review.id));
    return rows.map((row) => ({
      id: row.review.id,
      status: row.review.status as ReviewStatus,
      rating: row.review.rating,
      title: row.review.title,
      body: row.review.body,
      displayName: row.review.displayName,
      displayCity: row.review.displayCity,
      photoConsent: row.review.photoConsent,
      createdAt: row.review.createdAt.toISOString(),
      moderatedAt: row.review.moderatedAt?.toISOString() ?? null,
      moderatedBy: row.moderatorName ?? null,
      rejectionReason: (row.review.rejectionReason as ReviewRejectReason | null) ?? null,
      product: {
        id: row.review.productId,
        title: row.productTitle,
        slug: row.productSlug,
        imageUrl: row.imageKey ? this.storage.publicUrl(MEDIA_BUCKET, row.imageKey) : null,
      },
      variantTitle: optionName(row.variantTitle),
      orderNumber: row.orderNumber,
      customer:
        row.review.customerId && row.customerName
          ? { id: row.review.customerId, name: row.customerName }
          : null,
      photos: photos
        .filter((photo) => photo.reviewId === row.review.id)
        .map((photo) => ({ id: photo.id, width: photo.width ?? 0, height: photo.height ?? 0 })),
    }));
  }

  private photosOf(reviewIds: string[]): Promise<PhotoRow[]> {
    if (reviewIds.length === 0) return Promise.resolve([]);
    return this.db
      .select()
      .from(reviewPhotos)
      .where(inArray(reviewPhotos.reviewId, reviewIds))
      .orderBy(asc(reviewPhotos.position));
  }

  private async require(id: string): Promise<ReviewRow> {
    const [row] = await this.db.select().from(reviews).where(eq(reviews.id, id)).limit(1);
    if (!row) throw AppError.notFound('Review not found.');
    return row;
  }

  private async removeQuietly(bucket: string, keys: string[]) {
    if (keys.length === 0) return;
    // Storage clean-up is best effort: a leftover file is harmless, a failed request is not.
    await this.storage
      .remove(bucket, keys)
      .catch((error: unknown) => this.logger.warn({ err: error }, 'Could not remove review files'));
  }

  private record(
    tx: DbOrTx,
    admin: AdminPrincipal,
    request: RequestMeta,
    action: string,
    reviewId: string,
    changes: Record<string, unknown>,
  ) {
    return this.audit.record(
      {
        actor: { type: 'admin', id: admin.adminId, display: admin.name },
        action,
        entityType: 'review',
        entityId: reviewId,
        changes,
        request,
      },
      tx,
    );
  }
}
