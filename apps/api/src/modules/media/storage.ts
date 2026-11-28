/** Public renditions (served to customers, cached forever under content-hashed names). */
export const MEDIA_BUCKET = 'media';
/** Private originals exactly as uploaded, kept for re-processing. */
export const ORIGINALS_BUCKET = 'media-originals';
/** Private supplier CSV files for product imports, removed after 30 days. */
export const IMPORTS_BUCKET = 'imports';

export const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';

/** Where the browser sends a file directly, bypassing the API's request-size limit. */
export interface UploadTarget {
  url: string;
  method: 'PUT';
  headers: Record<string, string>;
}

/**
 * Object storage used for product images (docs/PLAN.md §7.1, D14). S3-compatible storage (Neon) in deployed
 * environments; the local disk in development and tests.
 */
export interface ObjectStorage {
  /**
   * A short-lived URL the browser can PUT one file to. With `size`, storage refuses any other size,
   * so the link can't be used to upload something bigger than was declared.
   */
  createUploadTarget(
    bucket: string,
    key: string,
    contentType: string,
    size?: number,
  ): Promise<UploadTarget>;
  /** The object's bytes; throws ObjectNotFoundError, or ObjectTooLargeError above `maxBytes`. */
  download(bucket: string, key: string, maxBytes: number): Promise<Buffer>;
  upload(
    bucket: string,
    key: string,
    body: Buffer,
    options: { contentType: string; cacheControl: string },
  ): Promise<void>;
  remove(bucket: string, keys: string[]): Promise<void>;
  /** Address of an object in the public bucket. */
  publicUrl(bucket: string, key: string): string;
}

export const OBJECT_STORAGE = Symbol('OBJECT_STORAGE');

export class ObjectNotFoundError extends Error {}
export class ObjectTooLargeError extends Error {}
