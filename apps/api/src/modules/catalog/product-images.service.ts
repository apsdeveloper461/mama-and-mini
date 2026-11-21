import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  PRODUCT_IMAGE_MAX_BYTES,
  PRODUCT_IMAGES_MAX,
  type ImageUploadRequest,
  type ImageUploadTarget,
  type ProductImage,
} from '@mm/contracts';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { AppError } from '../../common/errors/app-error';
import type { AppRequest } from '../../common/http/app-request';
import type { AdminPrincipal } from '../../common/security/principal';
import { AppConfig } from '../../config/app-config';
import { DATABASE, type Database, type DbOrTx } from '../../database/database.module';
import { uuidv7 } from '../../database/ids';
import { productImages, products, type ImageRendition } from '../../database/schema';
import { AuditService } from '../audit/audit.module';
import { equalHex, hmac } from '../auth/crypto';
import { ImageRejectedError, processImage } from '../media/image-processing';
import {
  IMMUTABLE_CACHE,
  MEDIA_BUCKET,
  OBJECT_STORAGE,
  ORIGINALS_BUCKET,
  ObjectNotFoundError,
  ObjectTooLargeError,
  type ObjectStorage,
} from '../media/storage';

type ImageRow = typeof productImages.$inferSelect;
type RequestMeta = Pick<AppRequest, 'clientIp' | 'headers' | 'id'>;

const UPLOAD_TTL_MS = 15 * 60 * 1000;
const EXTENSIONS: Record<ImageUploadRequest['contentType'], string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

interface UploadClaim {
  productId: string;
  key: string;
  exp: number;
}

/**
 * Product photos (docs/PLAN.md §7.1 "Images"): the browser uploads the original straight to
 * private storage, then the API checks it, strips its metadata and publishes WebP renditions under
 * content-hashed names. Originals stay private for re-processing.
 */
@Injectable()
export class ProductImagesService {
  private readonly logger = new Logger('ProductImages');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
    private readonly config: AppConfig,
    private readonly audit: AuditService,
  ) {}

  /** Public URLs for a stored image. */
  toImage(row: ImageRow): ProductImage {
    const renditions = [...row.renditions]
      .sort((a, b) => a.width - b.width)
      .map((r) => ({ width: r.width, url: this.storage.publicUrl(MEDIA_BUCKET, r.key) }));
    return {
      id: row.id,
      altText: row.altText,
      position: row.position,
      width: row.width ?? 0,
      height: row.height ?? 0,
      url: renditions[renditions.length - 1]!.url,
      thumbnailUrl: renditions[0]!.url,
      renditions,
    };
  }

  async list(productId: string, tx: DbOrTx = this.db): Promise<ProductImage[]> {
    const rows = await tx
      .select()
      .from(productImages)
      .where(eq(productImages.productId, productId))
      .orderBy(asc(productImages.position), asc(productImages.createdAt));
    return rows.map((row) => this.toImage(row));
  }

  /** Main-photo thumbnails for a page of products. */
  async thumbnails(productIds: string[]): Promise<Map<string, string>> {
    if (productIds.length === 0) return new Map();
    const rows = await this.db
      .selectDistinctOn([productImages.productId])
      .from(productImages)
      .where(inArray(productImages.productId, productIds))
      .orderBy(productImages.productId, asc(productImages.position), asc(productImages.createdAt));
    return new Map(rows.map((row) => [row.productId, this.toImage(row).thumbnailUrl]));
  }

  async createUpload(productId: string, input: ImageUploadRequest): Promise<ImageUploadTarget> {
    await this.requireProduct(productId);
    await this.assertRoom(productId);
    const key = `products/${productId}/${uuidv7()}.${EXTENSIONS[input.contentType]}`;
    const target = await this.storage.createUploadTarget(ORIGINALS_BUCKET, key, input.contentType);
    const exp = Date.now() + UPLOAD_TTL_MS;
    return {
      uploadUrl: target.url,
      method: target.method,
      headers: target.headers,
      uploadToken: this.signClaim({ productId, key, exp }),
      expiresAt: new Date(exp).toISOString(),
    };
  }

  /** Checks and publishes an uploaded original as the product's next photo. */
  async add(
    productId: string,
    uploadToken: string,
    altText: string,
    admin: AdminPrincipal,
    request: RequestMeta,
  ): Promise<ProductImage> {
    const claim = this.verifyClaim(uploadToken, productId);
    await this.requireProduct(productId);
    await this.assertRoom(productId);

    let original: Buffer;
    try {
      original = await this.storage.download(ORIGINALS_BUCKET, claim.key, PRODUCT_IMAGE_MAX_BYTES);
    } catch (error) {
      if (error instanceof ObjectNotFoundError) {
        throw new AppError(
          'VALIDATION_FAILED',
          "We didn't receive the photo. Try uploading it again.",
        );
      }
      if (error instanceof ObjectTooLargeError) {
        await this.discardOriginal(claim.key);
        throw new AppError('PAYLOAD_TOO_LARGE', 'Photos can be up to 10 MB.');
      }
      throw error;
    }

    let processed;
    try {
      processed = await processImage(original);
    } catch (error) {
      if (!(error instanceof ImageRejectedError)) throw error;
      await this.discardOriginal(claim.key);
      throw new AppError('VALIDATION_FAILED', error.message, {
        errors: [{ path: 'file', code: 'invalid_image', message: error.message }],
      });
    }

    const renditions: ImageRendition[] = [];
    for (const rendition of processed.renditions) {
      const key = `products/${productId}/${processed.hash}-${rendition.width}.webp`;
      await this.storage.upload(MEDIA_BUCKET, key, rendition.data, {
        contentType: 'image/webp',
        cacheControl: IMMUTABLE_CACHE,
      });
      renditions.push({ width: rendition.width, key, format: 'webp' });
    }

    const row = await this.db.transaction(async (tx) => {
      const [{ next }] = (await tx
        .select({ next: sql<number>`coalesce(max(${productImages.position}) + 1, 0)::int` })
        .from(productImages)
        .where(eq(productImages.productId, productId))) as [{ next: number }];
      const [created] = await tx
        .insert(productImages)
        .values({
          productId,
          storageKey: claim.key,
          altText,
          position: next,
          width: processed.width,
          height: processed.height,
          renditions,
        })
        .returning();
      await this.record(tx, admin, request, 'product.image_add', productId, {
        imageId: created!.id,
      });
      return created!;
    });
    return this.toImage(row);
  }

  async updateAlt(
    productId: string,
    imageId: string,
    altText: string,
    admin: AdminPrincipal,
    request: RequestMeta,
  ): Promise<ProductImage> {
    const [row] = await this.db
      .update(productImages)
      .set({ altText })
      .where(and(eq(productImages.id, imageId), eq(productImages.productId, productId)))
      .returning();
    if (!row) throw AppError.notFound('Photo not found.');
    await this.record(this.db, admin, request, 'product.image_update', productId, { imageId });
    return this.toImage(row);
  }

  /** Sets the display order; the first photo becomes the main one. */
  async reorder(
    productId: string,
    imageIds: string[],
    admin: AdminPrincipal,
    request: RequestMeta,
  ): Promise<ProductImage[]> {
    return this.db.transaction(async (tx) => {
      const current = await tx
        .select({ id: productImages.id })
        .from(productImages)
        .where(eq(productImages.productId, productId));
      const known = new Set(current.map((row) => row.id));
      if (
        imageIds.length !== known.size ||
        new Set(imageIds).size !== imageIds.length ||
        imageIds.some((id) => !known.has(id))
      ) {
        throw new AppError('VALIDATION_FAILED', 'Send every photo of this product exactly once.');
      }
      for (const [position, id] of imageIds.entries()) {
        await tx.update(productImages).set({ position }).where(eq(productImages.id, id));
      }
      await this.record(tx, admin, request, 'product.image_reorder', productId, { imageIds });
      return this.list(productId, tx);
    });
  }

  async remove(
    productId: string,
    imageId: string,
    admin: AdminPrincipal,
    request: RequestMeta,
  ): Promise<void> {
    const [row] = await this.db
      .delete(productImages)
      .where(and(eq(productImages.id, imageId), eq(productImages.productId, productId)))
      .returning();
    if (!row) throw AppError.notFound('Photo not found.');
    await this.record(this.db, admin, request, 'product.image_remove', productId, { imageId });
    // Storage clean-up is best effort: a leftover file is harmless, a failed request is not.
    await Promise.allSettled([
      this.storage.remove(
        MEDIA_BUCKET,
        row.renditions.map((r) => r.key),
      ),
      this.storage.remove(ORIGINALS_BUCKET, [row.storageKey]),
    ]);
  }

  // ── internals ────────────────────────────────────────────────────────────

  private signClaim(claim: UploadClaim): string {
    const payload = Buffer.from(JSON.stringify(claim)).toString('base64url');
    return `${payload}.${hmac(this.config.env.OTP_HMAC_SECRET, `product-image:${payload}`)}`;
  }

  /** The upload token names the product and object; it can't be pointed at anything else. */
  private verifyClaim(token: string, productId: string): UploadClaim {
    const [payload, signature] = token.split('.');
    const expected = payload
      ? hmac(this.config.env.OTP_HMAC_SECRET, `product-image:${payload}`)
      : '';
    if (!payload || !signature || !equalHex(expected, signature)) {
      throw new AppError(
        'TOKEN_INVALID',
        'This upload is not valid. Try uploading the photo again.',
      );
    }
    const claim = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as UploadClaim;
    if (claim.productId !== productId) {
      throw new AppError('TOKEN_INVALID', 'This upload belongs to another product.');
    }
    if (claim.exp < Date.now()) {
      throw new AppError('TOKEN_INVALID', 'This upload expired. Try uploading the photo again.');
    }
    return claim;
  }

  private async requireProduct(productId: string) {
    const [product] = await this.db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);
    if (!product) throw AppError.notFound('Product not found.');
  }

  private async assertRoom(productId: string) {
    const [{ count }] = (await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(productImages)
      .where(eq(productImages.productId, productId))) as [{ count: number }];
    if (count >= PRODUCT_IMAGES_MAX) {
      throw new AppError('CONFLICT', `A product can have up to ${PRODUCT_IMAGES_MAX} photos.`);
    }
  }

  private async discardOriginal(key: string) {
    await this.storage
      .remove(ORIGINALS_BUCKET, [key])
      .catch((error: unknown) => this.logger.warn({ err: error }, 'Could not remove an original'));
  }

  private record(
    tx: DbOrTx,
    admin: AdminPrincipal,
    request: RequestMeta,
    action: string,
    productId: string,
    changes: Record<string, unknown>,
  ) {
    return this.audit.record(
      {
        actor: { type: 'admin', id: admin.adminId, display: admin.name },
        action,
        entityType: 'product',
        entityId: productId,
        changes,
        request,
      },
      tx,
    );
  }
}
