import { randomUUID } from 'node:crypto';
import { CreateBucketCommand, PutBucketPolicyCommand, S3Client } from '@aws-sdk/client-s3';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadEnv } from '../../src/config/env';
import { S3Storage } from '../../src/modules/media/s3-storage';
import { ObjectNotFoundError, ObjectTooLargeError } from '../../src/modules/media/storage';

describe('choosing the storage driver', () => {
  const env = (overrides: Record<string, string | undefined>) =>
    loadEnv({ ...process.env, STORAGE_DRIVER: undefined, ...overrides });

  it('uses S3 when an endpoint is given, and checks its credentials', () => {
    expect(
      env({ S3_ENDPOINT: 'https://example.test', S3_ACCESS_KEY_ID: 'a', S3_SECRET_ACCESS_KEY: 'b' })
        .STORAGE_DRIVER,
    ).toBe('s3');
    expect(() => env({ STORAGE_DRIVER: 's3' })).toThrow(/S3_ENDPOINT/);
    expect(env({}).STORAGE_DRIVER).toBe('local');
  });

  it('builds public addresses path-style, or from a CDN', () => {
    const options = {
      endpoint: 'https://br-x.storage.example.test/',
      region: 'us-east-1',
      accessKeyId: 'a',
      secretAccessKey: 'b',
      forcePathStyle: true,
      bucketPrefix: '',
    };
    expect(new S3Storage(options).publicUrl('media', 'products/a b/1.webp')).toBe(
      'https://br-x.storage.example.test/media/products/a%20b/1.webp',
    );
    expect(
      new S3Storage({ ...options, bucketPrefix: 'mm-prod-' }).publicUrl('media', 'x.webp'),
    ).toBe('https://br-x.storage.example.test/mm-prod-media/x.webp');
    expect(
      new S3Storage({ ...options, publicBaseUrl: 'https://cdn.example.test' }).publicUrl(
        'media',
        'x.webp',
      ),
    ).toBe('https://cdn.example.test/x.webp');
  });
});

/**
 * Against a real S3-compatible server (MinIO locally, or a Neon branch) when S3_TEST_ENDPOINT,
 * S3_TEST_ACCESS_KEY_ID and S3_TEST_SECRET_ACCESS_KEY are set. Uses its own throwaway buckets.
 */
const endpoint = process.env.S3_TEST_ENDPOINT;
/** Only used when the block below runs. */
const testEndpoint = endpoint ?? 'http://localhost:9000';
describe.runIf(Boolean(endpoint))('S3 storage against a real server', () => {
  const prefix = `mm-test-${randomUUID().slice(0, 8)}-`;
  const credentials = {
    accessKeyId: process.env.S3_TEST_ACCESS_KEY_ID ?? '',
    secretAccessKey: process.env.S3_TEST_SECRET_ACCESS_KEY ?? '',
  };
  const region = process.env.S3_TEST_REGION ?? 'us-east-1';
  const storage = new S3Storage({
    endpoint: testEndpoint,
    region,
    ...credentials,
    forcePathStyle: true,
    bucketPrefix: prefix,
  });
  const admin = new S3Client({ endpoint: testEndpoint, region, credentials, forcePathStyle: true });

  beforeAll(async () => {
    for (const name of ['media', 'media-originals']) {
      await admin.send(new CreateBucketCommand({ Bucket: `${prefix}${name}` }));
    }
    // What "public read" means for the media bucket (set at creation on Neon).
    await admin.send(
      new PutBucketPolicyCommand({
        Bucket: `${prefix}media`,
        Policy: JSON.stringify({
          Version: '2012-10-17',
          Statement: [
            {
              Effect: 'Allow',
              Principal: { AWS: ['*'] },
              Action: ['s3:GetObject'],
              Resource: [`arn:aws:s3:::${prefix}media/*`],
            },
          ],
        }),
      }),
    );
  });

  afterAll(() => admin.destroy());

  it('lets a browser PUT to an upload URL with the agreed content type only', async () => {
    const key = `uploads/${randomUUID()}.jpg`;
    const target = await storage.createUploadTarget('media-originals', key, 'image/jpeg');
    const photo = Buffer.from('not really a jpeg, but bytes all the same');

    const wrongType = await fetch(target.url, {
      method: 'PUT',
      headers: { 'content-type': 'text/html' },
      body: photo,
    });
    expect(wrongType.ok).toBe(false);

    const put = await fetch(target.url, {
      method: target.method,
      headers: target.headers,
      body: photo,
    });
    expect(put.status).toBe(200);
    expect(await storage.download('media-originals', key, 1_000)).toEqual(photo);
    await expect(storage.download('media-originals', key, 10)).rejects.toBeInstanceOf(
      ObjectTooLargeError,
    );
  });

  it('refuses a bigger file than the size the upload link was made for', async () => {
    const key = `uploads/${randomUUID()}.jpg`;
    const declared = Buffer.from('exactly twenty bytes');
    const target = await storage.createUploadTarget(
      'media-originals',
      key,
      'image/jpeg',
      declared.length,
    );
    const bigger = await fetch(target.url, {
      method: 'PUT',
      headers: target.headers,
      body: Buffer.concat([declared, Buffer.alloc(5_000)]),
    });
    expect(bigger.ok).toBe(false);
    const exact = await fetch(target.url, {
      method: 'PUT',
      headers: target.headers,
      body: declared,
    });
    expect(exact.status).toBe(200);
  });

  it('keeps originals private and serves the public bucket to anyone', async () => {
    const key = `products/${randomUUID()}/640.webp`;
    const bytes = Buffer.from('webp bytes');
    await storage.upload('media', key, bytes, {
      contentType: 'image/webp',
      cacheControl: 'public, max-age=31536000, immutable',
    });
    await storage.upload('media-originals', key, bytes, {
      contentType: 'image/webp',
      cacheControl: 'private, no-store',
    });

    const shown = await fetch(storage.publicUrl('media', key));
    expect(shown.status).toBe(200);
    expect(shown.headers.get('content-type')).toBe('image/webp');
    expect(shown.headers.get('cache-control')).toContain('immutable');
    expect(Buffer.from(await shown.arrayBuffer())).toEqual(bytes);
    expect((await fetch(storage.publicUrl('media-originals', key))).ok).toBe(false);
  });

  it('deletes in batches, ignores missing keys, and reports missing objects', async () => {
    const keys = [`a/${randomUUID()}`, `b/${randomUUID()}`];
    for (const key of keys) {
      await storage.upload('media', key, Buffer.from(key), {
        contentType: 'text/plain',
        cacheControl: 'no-store',
      });
    }
    await storage.remove('media', [...keys, `missing/${randomUUID()}`]);
    await storage.remove('media', []);
    for (const key of keys) {
      await expect(storage.download('media', key, 1_000)).rejects.toBeInstanceOf(
        ObjectNotFoundError,
      );
    }
  });
});
