import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { AdminProduct, ImageUploadTarget, ProductImage } from '@mm/contracts';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { RATE_LIMITER } from '../../src/common/rate-limit/rate-limiter';
import type { MemoryRateLimiter } from '../../src/common/rate-limit/rate-limiter';
import { DATABASE, type Database } from '../../src/database/database.module';
import { runMigrations } from '../../src/database/migrate';
import { seedReference } from '../../src/database/seeds/seed-reference';
import { adminWithToken } from '../helpers/admin-session';
import { createTempDatabase } from '../helpers/temp-database';
import { ADMIN_KEY, createTestApp } from '../helpers/test-app';

const available = inject('databaseAvailable');

/** A JPEG straight from a "camera": EXIF (including where it was taken) and a rotation flag. */
function cameraPhoto(width: number, height: number, orientation = 1) {
  return sharp({
    create: { width, height, channels: 3, background: { r: 239, g: 86, b: 117 } },
  })
    .jpeg()
    .withExif({ IFD0: { Make: 'TestCam', Copyright: 'Family photo' } })
    .withMetadata({ orientation })
    .toBuffer();
}

describe.runIf(available)('product photos (PLAN §7.1, §10.6)', () => {
  let app: NestExpressApplication;
  let drop: () => Promise<void>;
  let storageDir: string;
  let originalUrl: string | undefined;
  let owner: string;
  let viewer: string;
  let product: AdminProduct;

  const api = (method: 'get' | 'post' | 'patch' | 'put' | 'delete', path: string, token = owner) =>
    request(app.getHttpServer())
      [method](path)
      .set('x-mm-bff-key', ADMIN_KEY)
      .set('authorization', `Bearer ${token}`);
  /** The storage URLs point at this API; supertest needs only their path and query. */
  const local = (url: string) => {
    const parsed = new URL(url);
    return `${parsed.pathname}${parsed.search}`;
  };

  async function upload(body: Buffer, contentType = 'image/jpeg', productId = product.id) {
    const target = (
      await api('post', `/v1/admin/products/${productId}/images/uploads`)
        .send({ contentType, size: body.length })
        .expect(200)
    ).body as ImageUploadTarget;
    await request(app.getHttpServer())
      .put(local(target.uploadUrl))
      .set('content-type', contentType)
      .send(body)
      .expect(204);
    return target;
  }

  beforeAll(async () => {
    const temp = await createTempDatabase();
    drop = temp.drop;
    await runMigrations(temp.url);
    originalUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = temp.url;
    storageDir = await mkdtemp(join(tmpdir(), 'mm-media-'));
    process.env.LOCAL_STORAGE_DIR = storageDir;
    app = await createTestApp();
    const db = app.get<Database>(DATABASE);
    await seedReference(db);
    owner = (await adminWithToken(app, 'owner')).token;
    viewer = (await adminWithToken(app, 'viewer')).token;
    const categories = (await api('get', '/v1/admin/categories').expect(200)).body.data as Array<{
      id: string;
      path: string;
    }>;
    product = (
      await api('post', '/v1/admin/products')
        .send({
          title: 'Muslin swaddle',
          primaryCategoryId: categories.find((c) => c.path === 'mini-world/baby-care')!.id,
          variants: [{ sku: 'SWADDLE-1', priceMinor: 1_450_00 }],
        })
        .expect(201)
    ).body;
  }, 90_000);

  afterAll(async () => {
    await app?.close();
    process.env.DATABASE_URL = originalUrl;
    delete process.env.LOCAL_STORAGE_DIR;
    await drop?.();
    await rm(storageDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    (app.get(RATE_LIMITER) as MemoryRateLimiter).reset();
  });

  it('publishes WebP renditions without the camera metadata, upright', async () => {
    const target = await upload(await cameraPhoto(900, 1200, 6));
    const added = await api('post', `/v1/admin/products/${product.id}/images`)
      .send({ uploadToken: target.uploadToken, altText: 'Blush swaddle folded on a cot' })
      .expect(201);
    const image = added.body as ProductImage;
    // Orientation 6 means the camera was turned: the upright photo is landscape.
    expect(image).toMatchObject({ width: 1200, height: 900, position: 0 });
    expect(image.renditions.map((r) => r.width)).toEqual([320, 640, 960, 1200]);

    const served = await request(app.getHttpServer()).get(local(image.url)).expect(200);
    expect(served.headers['content-type']).toBe('image/webp');
    expect(served.headers['cache-control']).toContain('immutable');
    expect(served.headers['cross-origin-resource-policy']).toBe('cross-origin');
    const meta = await sharp(served.body as Buffer).metadata();
    expect(meta).toMatchObject({ format: 'webp', width: 1200, height: 900 });
    expect(meta.exif).toBeUndefined();

    const detail = (await api('get', `/v1/admin/products/${product.id}`).expect(200)).body;
    expect(detail.images).toHaveLength(1);
    const list = (await api('get', '/v1/admin/products?q=muslin').expect(200)).body;
    expect(list.data[0].imageUrl).toBe(image.thumbnailUrl);
  });

  it('rejects files that are not usable photos and removes the upload', async () => {
    const fake = await upload(Buffer.from('this is not a picture at all'), 'image/png');
    const rejected = await api('post', `/v1/admin/products/${product.id}/images`)
      .send({ uploadToken: fake.uploadToken, altText: 'Pretend photo' })
      .expect(400);
    expect(rejected.body.errors[0]).toMatchObject({ path: 'file', code: 'invalid_image' });
    const { key } = JSON.parse(
      Buffer.from(fake.uploadToken.split('.')[0]!, 'base64url').toString('utf8'),
    ) as { key: string };
    const originals = await readdir(join(storageDir, 'media-originals', 'products', product.id));
    expect(originals).not.toContain(key.split('/').pop());

    const tiny = await upload(await cameraPhoto(200, 200));
    const small = await api('post', `/v1/admin/products/${product.id}/images`)
      .send({ uploadToken: tiny.uploadToken, altText: 'Tiny photo' })
      .expect(400);
    expect(small.body.detail).toMatch(/too small/);

    await api('post', `/v1/admin/products/${product.id}/images/uploads`)
      .send({ contentType: 'image/gif', size: 100 })
      .expect(400);
    await api('post', `/v1/admin/products/${product.id}/images/uploads`)
      .send({ contentType: 'image/jpeg', size: 11 * 1024 * 1024 })
      .expect(400);
  });

  it('only accepts uploads with a valid token for this product and file type', async () => {
    const target = (
      await api('post', `/v1/admin/products/${product.id}/images/uploads`)
        .send({ contentType: 'image/jpeg', size: 1000 })
        .expect(200)
    ).body as ImageUploadTarget;
    await request(app.getHttpServer())
      .put(local(target.uploadUrl))
      .set('content-type', 'image/png')
      .send(Buffer.from('x'))
      .expect(400);
    await request(app.getHttpServer())
      .put(local(target.uploadUrl).replace(/token=[^.]+/, 'token=eyJmYWtlIjp0cnVlfQ'))
      .set('content-type', 'image/jpeg')
      .send(Buffer.from('x'))
      .expect(401);
    await api('post', `/v1/admin/products/${product.id}/images`)
      .send({
        uploadToken: `${target.uploadToken.split('.')[0]}.${'0'.repeat(64)}`,
        altText: 'Forged',
      })
      .expect(401);

    // The private originals bucket is never served, and paths can't climb out of storage.
    await request(app.getHttpServer())
      .get('/v1/local-storage/public/media-originals/products/x.jpg')
      .expect(404);
    await request(app.getHttpServer()).get('/v1/local-storage/public/media/../.env').expect(404);
  });

  it('reorders, describes and removes photos', async () => {
    const second = await upload(await cameraPhoto(800, 800));
    const added = (
      await api('post', `/v1/admin/products/${product.id}/images`)
        .send({ uploadToken: second.uploadToken, altText: 'Mint swaddle' })
        .expect(201)
    ).body as ProductImage;
    const before = (await api('get', `/v1/admin/products/${product.id}`).expect(200)).body
      .images as ProductImage[];
    const reversed = [...before].reverse().map((image) => image.id);

    const reordered = await api('put', `/v1/admin/products/${product.id}/images/order`)
      .send({ imageIds: reversed })
      .expect(200);
    expect(reordered.body.map((image: ProductImage) => image.id)).toEqual(reversed);
    await api('put', `/v1/admin/products/${product.id}/images/order`)
      .send({ imageIds: [reversed[0]] })
      .expect(400);

    const described = await api('patch', `/v1/admin/products/${product.id}/images/${added.id}`)
      .send({ altText: 'Mint muslin swaddle, unfolded' })
      .expect(200);
    expect(described.body.altText).toBe('Mint muslin swaddle, unfolded');

    await api('delete', `/v1/admin/products/${product.id}/images/${added.id}`).expect(204);
    await request(app.getHttpServer()).get(local(added.url)).expect(404);
    await api('delete', `/v1/admin/products/${product.id}/images/${added.id}`).expect(404);
  });

  it('needs product:write to change photos', async () => {
    await api('post', `/v1/admin/products/${product.id}/images/uploads`, viewer)
      .send({ contentType: 'image/jpeg', size: 1000 })
      .expect(403);
  });
});
