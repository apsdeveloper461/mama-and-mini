import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { Controller, Get, HttpCode, Inject, Param, Put, Query, Req, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { PRODUCT_IMAGE_MAX_BYTES } from '@mm/contracts';
import type { Response } from 'express';
import { AppError } from '../../common/errors/app-error';
import type { AppRequest } from '../../common/http/app-request';
import { Public } from '../../common/security/auth.decorators';
import { equalHex, hmac } from '../auth/crypto';
import {
  MEDIA_BUCKET,
  OBJECT_STORAGE,
  ObjectNotFoundError,
  ObjectTooLargeError,
  type ObjectStorage,
  type UploadTarget,
} from './storage';

const UPLOAD_TTL_MS = 15 * 60 * 1000;
const SAFE_KEY = /^[a-z0-9][a-z0-9/_.-]*$/i;
const CONTENT_TYPES: Record<string, string> = {
  webp: 'image/webp',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
};

interface UploadClaim {
  bucket: string;
  key: string;
  contentType: string;
  exp: number;
}

/**
 * Development and test storage: files on the local disk, uploads through a signed URL on this API
 * (mirroring Supabase's signed uploads). Never used in staging or production (env validation).
 */
export class LocalDiskStorage implements ObjectStorage {
  private readonly root: string;

  constructor(
    rootDir: string,
    private readonly apiPublicUrl: string,
    private readonly secret: string,
  ) {
    this.root = resolve(rootDir);
  }

  private pathFor(bucket: string, key: string): string {
    if (!SAFE_KEY.test(bucket) || !SAFE_KEY.test(key) || key.split('/').includes('..')) {
      throw new ObjectNotFoundError(key);
    }
    const path = resolve(this.root, bucket, key);
    if (!path.startsWith(`${this.root}${sep}`)) throw new ObjectNotFoundError(key);
    return path;
  }

  private sign(payload: string): string {
    return hmac(this.secret, `local-upload:${payload}`);
  }

  async createUploadTarget(
    bucket: string,
    key: string,
    contentType: string,
  ): Promise<UploadTarget> {
    this.pathFor(bucket, key);
    const claim: UploadClaim = { bucket, key, contentType, exp: Date.now() + UPLOAD_TTL_MS };
    const payload = Buffer.from(JSON.stringify(claim)).toString('base64url');
    const token = `${payload}.${this.sign(payload)}`;
    return {
      url: `${this.apiPublicUrl.replace(/\/$/, '')}/v1/local-storage/upload?token=${token}`,
      method: 'PUT',
      headers: { 'content-type': contentType },
    };
  }

  verifyUploadToken(token: string | undefined): UploadClaim {
    const [payload, signature] = (token ?? '').split('.');
    if (!payload || !signature || !equalHex(this.sign(payload), signature)) {
      throw new AppError('TOKEN_INVALID', 'This upload link is not valid.');
    }
    const claim = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as UploadClaim;
    if (claim.exp < Date.now())
      throw new AppError('TOKEN_INVALID', 'This upload link has expired.');
    return claim;
  }

  async write(bucket: string, key: string, body: Buffer): Promise<void> {
    const path = this.pathFor(bucket, key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, body);
  }

  async download(bucket: string, key: string, maxBytes: number): Promise<Buffer> {
    const path = this.pathFor(bucket, key);
    const info = await stat(path).catch(() => null);
    if (!info?.isFile()) throw new ObjectNotFoundError(key);
    if (info.size > maxBytes) throw new ObjectTooLargeError(key);
    return readFile(path);
  }

  async upload(bucket: string, key: string, body: Buffer): Promise<void> {
    await this.write(bucket, key, body);
  }

  async remove(bucket: string, keys: string[]): Promise<void> {
    await Promise.all(keys.map((key) => rm(this.pathFor(bucket, key), { force: true })));
  }

  publicUrl(bucket: string, key: string): string {
    return `${this.apiPublicUrl.replace(/\/$/, '')}/v1/local-storage/public/${bucket}/${key}`;
  }
}

async function readBody(req: AppRequest, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > limit) {
      throw new AppError('PAYLOAD_TOO_LARGE', 'That file is larger than 10 MB.');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/**
 * Stand-in for Supabase's signed uploads and public URLs. Both routes answer 404 unless the local
 * driver is active, so in staging and production they do nothing.
 */
@ApiExcludeController()
@Controller('local-storage')
export class LocalStorageController {
  constructor(@Inject(OBJECT_STORAGE) private readonly objects: ObjectStorage) {}

  private get storage(): LocalDiskStorage {
    if (!(this.objects instanceof LocalDiskStorage)) throw AppError.notFound();
    return this.objects;
  }

  @Put('upload')
  @HttpCode(204)
  @Public()
  async upload(@Query('token') token: string | undefined, @Req() req: AppRequest): Promise<void> {
    const claim = this.storage.verifyUploadToken(token);
    if (req.headers['content-type'] !== claim.contentType) {
      throw new AppError('VALIDATION_FAILED', 'The file type does not match the upload link.');
    }
    await this.storage.write(claim.bucket, claim.key, await readBody(req, PRODUCT_IMAGE_MAX_BYTES));
  }

  @Get('public/:bucket/*key')
  @Public()
  async serve(
    @Param('bucket') bucket: string,
    @Param('key') key: string | string[],
    @Res() res: Response,
  ): Promise<void> {
    const path = Array.isArray(key) ? key.join('/') : key;
    if (bucket !== MEDIA_BUCKET) throw AppError.notFound();
    let body: Buffer;
    try {
      body = await this.storage.download(bucket, path, PRODUCT_IMAGE_MAX_BYTES);
    } catch (error) {
      if (error instanceof ObjectNotFoundError) throw AppError.notFound();
      throw error;
    }
    const extension = path.split('.').pop()?.toLowerCase() ?? '';
    res.setHeader('content-type', CONTENT_TYPES[extension] ?? 'application/octet-stream');
    res.setHeader('cache-control', 'public, max-age=31536000, immutable');
    // The admin and storefront run on other origins in development.
    res.setHeader('cross-origin-resource-policy', 'cross-origin');
    res.send(body);
  }
}
