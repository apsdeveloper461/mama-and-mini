import {
  DeleteObjectsCommand,
  GetObjectCommand,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  ObjectNotFoundError,
  ObjectTooLargeError,
  type ObjectStorage,
  type UploadTarget,
} from './storage';

export type S3StorageOptions = {
  /** e.g. https://br-xxxx.storage.c-1.ap-southeast-1.aws.neon.tech (no trailing slash). */
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Neon and most S3-compatible services need path-style addresses (endpoint/bucket/key). */
  forcePathStyle: boolean;
  /** Added before every bucket name, for services where bucket names are global (AWS S3). */
  bucketPrefix: string;
  /** Optional CDN in front of the public bucket; otherwise the endpoint itself. */
  publicBaseUrl?: string;
};

/** How long a browser has to PUT a file after asking for an upload URL. */
const UPLOAD_URL_SECONDS = 10 * 60;
/** S3 deletes at most 1,000 keys per request. */
const DELETE_BATCH = 1_000;

/**
 * Any S3-compatible object storage (Neon Object Storage, Cloudflare R2, AWS S3, MinIO), signed
 * with the API's own credentials, server-side only. The public bucket must be created as
 * public-read, and the buckets need a CORS rule allowing the storefront and admin to PUT.
 */
export class S3Storage implements ObjectStorage {
  private readonly client: S3Client;
  private readonly base: string;

  constructor(private readonly options: S3StorageOptions) {
    this.base = options.endpoint.replace(/\/$/, '');
    this.client = new S3Client({
      endpoint: this.base,
      region: options.region,
      forcePathStyle: options.forcePathStyle,
      credentials: {
        accessKeyId: options.accessKeyId,
        secretAccessKey: options.secretAccessKey,
      },
      // Only send checksums when an operation requires one: S3-compatible services differ in
      // which of AWS's newer checksum headers they accept, and browsers can't add them to a PUT.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      maxAttempts: 3,
    });
  }

  private bucket(name: string): string {
    return `${this.options.bucketPrefix}${name}`;
  }

  async createUploadTarget(
    bucket: string,
    key: string,
    contentType: string,
    size?: number,
  ): Promise<UploadTarget> {
    const url = await getSignedUrl(
      this.client,
      new PutObjectCommand({
        Bucket: this.bucket(bucket),
        Key: key,
        ContentType: contentType,
        ...(size ? { ContentLength: size } : {}),
      }),
      // Type and size are part of the signature: the browser must send exactly these (it sets
      // Content-Length from the file itself), so a bigger file is refused by storage.
      {
        expiresIn: UPLOAD_URL_SECONDS,
        signableHeaders: new Set(size ? ['content-type', 'content-length'] : ['content-type']),
      },
    );
    return { url, method: 'PUT', headers: { 'content-type': contentType } };
  }

  async download(bucket: string, key: string, maxBytes: number): Promise<Buffer> {
    let response;
    try {
      response = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket(bucket), Key: key }),
        { abortSignal: AbortSignal.timeout(15_000) },
      );
    } catch (error) {
      if (notFound(error)) throw new ObjectNotFoundError(key);
      throw error;
    }
    const body = response.Body;
    if (!body) throw new ObjectNotFoundError(key);
    if ((response.ContentLength ?? 0) > maxBytes) {
      // Don't read a body we're going to refuse.
      (body as { destroy?: () => void }).destroy?.();
      throw new ObjectTooLargeError(key);
    }
    const bytes = Buffer.from(await body.transformToByteArray());
    if (bytes.length > maxBytes) throw new ObjectTooLargeError(key);
    return bytes;
  }

  async upload(
    bucket: string,
    key: string,
    body: Buffer,
    options: { contentType: string; cacheControl: string },
  ): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket(bucket),
        Key: key,
        Body: body,
        ContentType: options.contentType,
        CacheControl: options.cacheControl,
      }),
      { abortSignal: AbortSignal.timeout(15_000) },
    );
  }

  async remove(bucket: string, keys: string[]): Promise<void> {
    for (let start = 0; start < keys.length; start += DELETE_BATCH) {
      const batch = keys.slice(start, start + DELETE_BATCH);
      const result = await this.client.send(
        new DeleteObjectsCommand({
          Bucket: this.bucket(bucket),
          Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
        }),
        { abortSignal: AbortSignal.timeout(10_000) },
      );
      // Deleting a key that isn't there is fine; anything else is a real failure.
      const failed = (result.Errors ?? []).filter((error) => error.Code !== 'NoSuchKey');
      if (failed.length > 0) {
        throw new Error(`S3 delete failed for ${failed.length} objects: ${failed[0]!.Code}`);
      }
    }
  }

  publicUrl(bucket: string, key: string): string {
    const path = key.split('/').map(encodeURIComponent).join('/');
    if (this.options.publicBaseUrl) return `${this.options.publicBaseUrl}/${path}`;
    return `${this.base}/${encodeURIComponent(this.bucket(bucket))}/${path}`;
  }
}

function notFound(error: unknown): boolean {
  if (error instanceof NoSuchKey) return true;
  return (
    error instanceof S3ServiceException &&
    (error.name === 'NotFound' ||
      error.name === 'NoSuchKey' ||
      error.$metadata.httpStatusCode === 404)
  );
}
