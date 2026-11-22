import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type {
  AdminDashboard,
  AdminOrder,
  AdminProduct,
  AdminReview,
  AdminReviewList,
  AdminShipping,
  CheckoutQuote,
  CustomerSessionResponse,
  ImageUploadTarget,
  MyReviews,
  PlacedOrder,
  ReviewPhoto,
  StoreFeaturedReviews,
  StoreReviewPage,
} from '@mm/contracts';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { RATE_LIMITER, type MemoryRateLimiter } from '../../src/common/rate-limit/rate-limiter';
import { DATABASE, type Database } from '../../src/database/database.module';
import { runMigrations } from '../../src/database/migrate';
import { seedReference } from '../../src/database/seeds/seed-reference';
import { adminWithToken } from '../helpers/admin-session';
import { createTempDatabase } from '../helpers/temp-database';
import { ADMIN_KEY, STOREFRONT_KEY, createTestApp } from '../helpers/test-app';

const available = inject('databaseAvailable');

/** A phone photo with EXIF, including where it was taken. */
function phonePhoto() {
  return sharp({ create: { width: 800, height: 600, channels: 3, background: '#ef5675' } })
    .jpeg()
    .withExif({ IFD0: { Make: 'TestPhone', Copyright: 'Family photo' } })
    .toBuffer();
}

describe.runIf(available)('reviews (PLAN §5.3, §5.4, §10.6)', () => {
  let app: NestExpressApplication;
  let drop: () => Promise<void>;
  let originalUrl: string | undefined;
  let storageDir: string;
  let owner: string;
  let viewer: string;
  let product: AdminProduct;
  let lahore: string;
  let ip = 60;

  const admin = (method: 'get' | 'post' | 'put', path: string, token = owner) =>
    request(app.getHttpServer())
      [method](path)
      .set('x-mm-bff-key', ADMIN_KEY)
      .set('authorization', `Bearer ${token}`);
  const me = (token: string, method: 'get' | 'post' | 'put', path: string) =>
    request(app.getHttpServer())
      [method](path)
      .set('x-mm-bff-key', STOREFRONT_KEY)
      .set('x-mm-client-ip', `203.0.113.${ip}`)
      .set('authorization', `Bearer ${token}`);
  const store = (path: string) =>
    request(app.getHttpServer()).get(path).set('x-mm-bff-key', STOREFRONT_KEY);
  const local = (url: string) => {
    const parsed = new URL(url);
    return `${parsed.pathname}${parsed.search}`;
  };

  async function register(name: string, email: string) {
    ip += 1;
    const session = (
      await request(app.getHttpServer())
        .post('/v1/store/auth/register')
        .set('x-mm-bff-key', STOREFRONT_KEY)
        .set('x-mm-client-ip', `203.0.113.${ip}`)
        .send({ name, email, phone: '0300 5556667', password: 'a long enough password' })
        .expect(201)
    ).body as CustomerSessionResponse;
    return session.tokens.accessToken;
  }

  async function order(token: string): Promise<string> {
    ip += 1; // placing orders is limited per address
    await me(token, 'post', '/v1/me/cart/items')
      .send({ variantId: product.variants[0]!.id, quantity: 1 })
      .expect(200);
    const quote = (
      await me(token, 'post', '/v1/me/checkout/quote').send({ cityId: lahore }).expect(200)
    ).body as CheckoutQuote;
    return (
      (
        await me(token, 'post', '/v1/me/orders')
          .set('idempotency-key', randomUUID())
          .send({
            contact: { name: 'Hina Malik', phone: '0300 5556667', email: 'hina@example.test' },
            address: { cityId: lahore, area: 'Gulberg', line1: 'House 3, Street 9' },
            expectedTotalMinor: quote.totalMinor,
          })
          .expect(201)
      ).body as PlacedOrder
    ).orderNumber;
  }

  async function deliver(number: string) {
    const steps: Array<Record<string, unknown>> = [
      { to: 'confirmed' },
      { to: 'packed' },
      { to: 'shipped', courierName: 'TCS', trackingNumber: '779912345' },
      { to: 'delivered' },
    ];
    for (const step of steps) {
      const current = (await admin('get', `/v1/admin/orders/${number}`).expect(200))
        .body as AdminOrder;
      await admin('post', `/v1/admin/orders/${number}/status`)
        .send({ ...step, expectedVersion: current.version })
        .expect(200);
    }
  }

  /** A delivered item for a new customer, ready to review. */
  async function deliveredItem(name: string) {
    const token = await register(name, `${randomUUID()}@example.test`);
    const number = await order(token);
    const before = (await me(token, 'get', '/v1/me/reviews').expect(200)).body as MyReviews;
    expect(before.toReview).toEqual([]); // not delivered yet
    await deliver(number);
    const mine = (await me(token, 'get', '/v1/me/reviews').expect(200)).body as MyReviews;
    expect(mine.toReview).toHaveLength(1);
    return { token, number, item: mine.toReview[0]! };
  }

  async function attachPhoto(token: string): Promise<ReviewPhoto> {
    const body = await phonePhoto();
    const target = (
      await me(token, 'post', '/v1/me/reviews/uploads')
        .send({ contentType: 'image/jpeg', size: body.length })
        .expect(200)
    ).body as ImageUploadTarget;
    await request(app.getHttpServer())
      .put(local(target.uploadUrl))
      .set('content-type', 'image/jpeg')
      .send(body)
      .expect(204);
    return (
      await me(token, 'post', '/v1/me/reviews/photos')
        .send({ uploadToken: target.uploadToken })
        .expect(200)
    ).body as ReviewPhoto;
  }

  beforeAll(async () => {
    const temp = await createTempDatabase();
    drop = temp.drop;
    await runMigrations(temp.url);
    originalUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = temp.url;
    storageDir = await mkdtemp(join(tmpdir(), 'mm-reviews-'));
    process.env.LOCAL_STORAGE_DIR = storageDir;
    app = await createTestApp();
    await seedReference(app.get<Database>(DATABASE));
    owner = (await adminWithToken(app, 'owner')).token;
    viewer = (await adminWithToken(app, 'viewer')).token;

    const categories = (await admin('get', '/v1/admin/categories').expect(200)).body.data as Array<{
      id: string;
      path: string;
    }>;
    const created = (
      await admin('post', '/v1/admin/products')
        .send({
          title: 'Wooden stacking rings',
          primaryCategoryId: categories.find((c) => c.path === 'mini-world/toys-and-games')!.id,
          variants: [{ sku: 'RINGS-1', priceMinor: 1_200_00, initialStock: 50 }],
        })
        .expect(201)
    ).body as AdminProduct;
    product = (
      await admin('post', `/v1/admin/products/${created.id}/publish`)
        .send({ expectedVersion: created.version })
        .expect(200)
    ).body as AdminProduct;

    const shipping = (await admin('get', '/v1/admin/shipping').expect(200)).body as AdminShipping;
    const major = shipping.zones.find((zone) => zone.name === 'Major cities')!;
    await admin('put', `/v1/admin/shipping/zones/${major.id}`)
      .send({
        name: major.name,
        description: major.description,
        rate: {
          feeMinor: 200_00,
          freeOverMinor: null,
          etaMinDays: 2,
          etaMaxDays: 4,
          isActive: true,
        },
      })
      .expect(200);
    lahore = shipping.cities.find((city) => city.name === 'Lahore')!.id;
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    process.env.DATABASE_URL = originalUrl;
    await drop?.();
    if (storageDir) await rm(storageDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    (app.get(RATE_LIMITER) as MemoryRateLimiter).reset();
  });

  it('takes a review of a delivered item once, and keeps it hidden until approved', async () => {
    const { token, item } = await deliveredItem('Hina Malik');
    const mine = (
      await me(token, 'post', '/v1/me/reviews')
        .send({ orderItemId: item.orderItemId, rating: 5, body: 'My son loves the colours.' })
        .expect(201)
    ).body as MyReviews;
    expect(mine.toReview).toEqual([]);
    expect(mine.written[0]).toMatchObject({ status: 'pending', rating: 5, photoCount: 0 });

    const again = await me(token, 'post', '/v1/me/reviews')
      .send({ orderItemId: item.orderItemId, rating: 4, body: 'Second try at this' })
      .expect(409);
    expect(again.body.detail).toMatch(/already reviewed/);

    const shown = (await store(`/v1/store/products/${product.id}/reviews`).expect(200))
      .body as StoreReviewPage;
    expect(shown.summary.count).toBe(0);

    const queue = (await admin('get', '/v1/admin/reviews').expect(200)).body as AdminReviewList;
    const waiting = queue.data.find((r) => r.id === mine.written[0]!.id)!;
    expect(waiting).toMatchObject({
      displayName: 'Hina',
      displayCity: 'Lahore',
      status: 'pending',
    });
    const dashboard = (await admin('get', '/v1/admin/dashboard').expect(200))
      .body as AdminDashboard;
    expect(dashboard.pendingReviews).toBeGreaterThanOrEqual(1);

    await admin('post', `/v1/admin/reviews/${waiting.id}/approve`).send({}).expect(200);
    await admin('post', `/v1/admin/reviews/${waiting.id}/approve`).send({}).expect(409);
    const published = (await store(`/v1/store/products/${product.id}/reviews`).expect(200))
      .body as StoreReviewPage;
    expect(published.summary).toMatchObject({
      count: 1,
      average: 5,
      distribution: [1, 0, 0, 0, 0],
    });
    expect(published.data[0]).toMatchObject({
      displayName: 'Hina',
      body: 'My son loves the colours.',
    });
    expect(JSON.stringify(published)).not.toContain('hina@');
  });

  it("refuses items that weren't delivered or aren't the customer's", async () => {
    const { item } = await deliveredItem('Sana Iqbal');
    const stranger = await register('Other Person', `${randomUUID()}@example.test`);
    await me(stranger, 'post', '/v1/me/reviews')
      .send({ orderItemId: item.orderItemId, rating: 1, body: 'Not my order at all' })
      .expect(404);

    const waiting = await register('Waiting Person', `${randomUUID()}@example.test`);
    const number = await order(waiting);
    const current = (await admin('get', `/v1/admin/orders/${number}`).expect(200))
      .body as AdminOrder;
    const notDelivered = await me(waiting, 'post', '/v1/me/reviews')
      .send({ orderItemId: current.items[0]!.id, rating: 3, body: 'Too early to say' })
      .expect(409);
    expect(notDelivered.body.detail).toMatch(/once your order has been delivered/);
    await me(waiting, 'post', '/v1/me/reviews')
      .send({ orderItemId: item.orderItemId, rating: 6, body: 'x' })
      .expect(400);
  });

  it('publishes consented photos only after approval, without their metadata', async () => {
    const { token, item } = await deliveredItem('Ayesha Khan');
    const photo = await attachPhoto(token);
    expect(photo).toMatchObject({ width: 800, height: 600 });

    const noConsent = await me(token, 'post', '/v1/me/reviews')
      .send({
        orderItemId: item.orderItemId,
        rating: 4,
        body: 'Nice toy',
        photoTokens: [photo.photoToken],
      })
      .expect(400);
    expect(JSON.stringify(noConsent.body)).toContain('photoConsent');

    // Another customer can't attach this photo to their own review.
    const other = await deliveredItem('Photo Borrower');
    const borrowed = await me(other.token, 'post', '/v1/me/reviews')
      .send({
        orderItemId: other.item.orderItemId,
        rating: 4,
        body: 'Using someone else photo',
        photoTokens: [photo.photoToken],
        photoConsent: true,
      })
      .expect(400);
    expect(borrowed.body.detail).toMatch(/photos is not valid/);

    const mine = (
      await me(token, 'post', '/v1/me/reviews')
        .send({
          orderItemId: item.orderItemId,
          rating: 4,
          title: 'Sturdy',
          body: 'Good wood, smooth edges.',
          photoTokens: [photo.photoToken],
          photoConsent: true,
        })
        .expect(201)
    ).body as MyReviews;
    expect(mine.written[0]).toMatchObject({ photoCount: 1, status: 'pending' });
    const id = mine.written[0]!.id;

    const review = (await admin('get', `/v1/admin/reviews/${id}`).expect(200)).body as AdminReview;
    expect(review.photos).toHaveLength(1);
    const privatePhoto = await admin(
      'get',
      `/v1/admin/reviews/${id}/photos/${review.photos[0]!.id}`,
    )
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    const meta = await sharp(privatePhoto.body as Buffer).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.exif).toBeUndefined();
    await admin('get', `/v1/admin/reviews/${id}`, viewer).expect(403);

    await admin('post', `/v1/admin/reviews/${id}/approve`)
      .send({ publishPhotos: true })
      .expect(200);
    const page = (await store(`/v1/store/products/${product.id}/reviews`).expect(200))
      .body as StoreReviewPage;
    const shown = page.data.find((r) => r.id === id)!;
    expect(shown.photos).toHaveLength(1);
    expect(shown.photos[0]!.alt).toContain('Wooden stacking rings');
    const publicPath = local(shown.photos[0]!.url);
    await request(app.getHttpServer()).get(publicPath).expect(200);

    // Below the homepage threshold (6) the section stays empty.
    const featured = (await store('/v1/store/reviews/featured').expect(200))
      .body as StoreFeaturedReviews;
    expect(featured.data).toEqual([]);

    // Taking it down deletes the public photo.
    await admin('post', `/v1/admin/reviews/${id}/reject`)
      .send({ reason: 'personal_details' })
      .expect(200);
    await request(app.getHttpServer()).get(publicPath).expect(404);
    const after = (await me(token, 'get', '/v1/me/reviews').expect(200)).body as MyReviews;
    expect(after.written[0]).toMatchObject({
      status: 'rejected',
      rejectionReason: 'It shows personal details',
      photoCount: 0,
    });
  });

  it('can publish the words but not the photos', async () => {
    const { token, item } = await deliveredItem('Rabia Noor');
    const photo = await attachPhoto(token);
    const id = (
      (
        await me(token, 'post', '/v1/me/reviews')
          .send({
            orderItemId: item.orderItemId,
            rating: 3,
            body: 'Okay for the price.',
            photoTokens: [photo.photoToken],
            photoConsent: true,
          })
          .expect(201)
      ).body as MyReviews
    ).written[0]!.id;
    const approved = (
      await admin('post', `/v1/admin/reviews/${id}/approve`)
        .send({ publishPhotos: false })
        .expect(200)
    ).body as AdminReview;
    expect(approved).toMatchObject({ status: 'approved', photos: [] });
    const page = (await store(`/v1/store/products/${product.id}/reviews`).expect(200))
      .body as StoreReviewPage;
    expect(page.data.find((r) => r.id === id)!.photos).toEqual([]);
  });

  it('accepts five reviews a day from one customer', async () => {
    const token = await register('Busy Reviewer', `${randomUUID()}@example.test`);
    // One at a time: the store limits how many open cash-on-delivery orders a customer has.
    for (let i = 0; i < 6; i += 1) await deliver(await order(token));
    const mine = (await me(token, 'get', '/v1/me/reviews').expect(200)).body as MyReviews;
    expect(mine.toReview).toHaveLength(6);
    for (const item of mine.toReview.slice(0, 5)) {
      await me(token, 'post', '/v1/me/reviews')
        .send({ orderItemId: item.orderItemId, rating: 5, body: 'Lovely, thank you' })
        .expect(201);
    }
    const sixth = await me(token, 'post', '/v1/me/reviews')
      .send({ orderItemId: mine.toReview[5]!.orderItemId, rating: 5, body: 'Lovely, thank you' })
      .expect(429);
    expect(sixth.body.detail).toMatch(/5 reviews a day/);
    const after = (await me(token, 'get', '/v1/me/reviews').expect(200)).body as MyReviews;
    expect(after.remainingToday).toBe(0);
  }, 60_000);
});
