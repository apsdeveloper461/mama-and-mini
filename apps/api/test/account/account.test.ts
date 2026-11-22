import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type {
  AdminOrder,
  AdminProduct,
  AdminShipping,
  CheckoutQuote,
  CustomerSessionResponse,
  MyAddressList,
  MyOrder,
  MyOrderList,
  MyProfile,
  MyWishlist,
  MyWishlistIds,
  PlacedOrder,
} from '@mm/contracts';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { RATE_LIMITER, type MemoryRateLimiter } from '../../src/common/rate-limit/rate-limiter';
import { DATABASE, type Database } from '../../src/database/database.module';
import { runMigrations } from '../../src/database/migrate';
import { productVariants } from '../../src/database/schema';
import { seedReference } from '../../src/database/seeds/seed-reference';
import { adminWithToken } from '../helpers/admin-session';
import { createTempDatabase } from '../helpers/temp-database';
import { ADMIN_KEY, STOREFRONT_KEY, createTestApp } from '../helpers/test-app';

const available = inject('databaseAvailable');

describe.runIf(available)('customer account pages (PLAN §3.4)', () => {
  let app: NestExpressApplication;
  let db: Database;
  let drop: () => Promise<void>;
  let originalUrl: string | undefined;
  let owner: string;
  let product: AdminProduct;
  let lahore: string;
  let karachi: string;
  let ip = 40;

  const admin = (method: 'get' | 'post' | 'put', path: string) =>
    request(app.getHttpServer())
      [method](path)
      .set('x-mm-bff-key', ADMIN_KEY)
      .set('authorization', `Bearer ${owner}`);
  const me = (token: string, method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string) =>
    request(app.getHttpServer())
      [method](path)
      .set('x-mm-bff-key', STOREFRONT_KEY)
      .set('x-mm-client-ip', `203.0.113.${ip}`)
      .set('authorization', `Bearer ${token}`);

  async function register(name: string, email: string, phone: string) {
    ip += 1;
    const session = (
      await request(app.getHttpServer())
        .post('/v1/store/auth/register')
        .set('x-mm-bff-key', STOREFRONT_KEY)
        .set('x-mm-client-ip', `203.0.113.${ip}`)
        .send({ name, email, phone, password: 'a long enough password' })
        .expect(201)
    ).body as CustomerSessionResponse;
    return session.tokens.accessToken;
  }

  async function order(token: string, quantity = 1): Promise<string> {
    ip += 1;
    await me(token, 'post', '/v1/me/cart/items')
      .send({ variantId: product.variants[0]!.id, quantity })
      .expect(200);
    const quote = (
      await me(token, 'post', '/v1/me/checkout/quote').send({ cityId: lahore }).expect(200)
    ).body as CheckoutQuote;
    const placed = (
      await me(token, 'post', '/v1/me/orders')
        .set('idempotency-key', randomUUID())
        .send({
          contact: { name: 'Zara Ali', phone: '0300 5556667', email: 'zara@example.test' },
          address: { cityId: lahore, area: 'DHA Phase 5', line1: 'House 7, Street 1' },
          expectedTotalMinor: quote.totalMinor,
        })
        .expect(201)
    ).body as PlacedOrder;
    return placed.orderNumber;
  }

  const stock = async () =>
    (
      await db
        .select({ stock: productVariants.stockOnHand })
        .from(productVariants)
        .where(eq(productVariants.id, product.variants[0]!.id))
    )[0]!.stock;

  beforeAll(async () => {
    const temp = await createTempDatabase();
    drop = temp.drop;
    await runMigrations(temp.url);
    originalUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = temp.url;
    app = await createTestApp();
    db = app.get<Database>(DATABASE);
    await seedReference(db);
    owner = (await adminWithToken(app, 'owner')).token;

    const categories = (await admin('get', '/v1/admin/categories').expect(200)).body.data as Array<{
      id: string;
      path: string;
    }>;
    const created = (
      await admin('post', '/v1/admin/products')
        .send({
          title: 'Musical mobile',
          primaryCategoryId: categories.find((c) => c.path === 'mini-world/toys-and-games')!.id,
          variants: [{ sku: 'MOBILE-1', priceMinor: 2_400_00, initialStock: 20 }],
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
    karachi = shipping.cities.find((city) => city.name === 'Karachi')!.id;
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    process.env.DATABASE_URL = originalUrl;
    await drop?.();
  });

  beforeEach(() => {
    (app.get(RATE_LIMITER) as MemoryRateLimiter).reset();
  });

  it('lists my orders and cancels one before it is packed, putting stock back', async () => {
    const token = await register('Zara Ali', 'zara@example.test', '0300 5556667');
    const first = await order(token, 2);
    const second = await order(token, 1);

    const list = (await me(token, 'get', '/v1/me/orders').expect(200)).body as MyOrderList;
    expect(list.data.map((o) => o.orderNumber)).toEqual([second, first]);
    expect(list.data[1]).toMatchObject({ itemCount: 2, status: 'pending_confirmation' });

    const detail = (await me(token, 'get', `/v1/me/orders/${first}`).expect(200)).body as MyOrder;
    expect(detail).toMatchObject({
      canCancel: true,
      delivery: { address: { area: 'DHA Phase 5' } },
    });

    const before = await stock();
    const cancelled = (
      await me(token, 'post', `/v1/me/orders/${first}/cancel`)
        .send({ reason: 'changed_mind', expectedStatus: 'pending_confirmation' })
        .expect(200)
    ).body as MyOrder;
    expect(cancelled).toMatchObject({ status: 'cancelled', canCancel: false });
    expect(await stock()).toBe(before + 2);

    // Staff see who cancelled and why.
    const staffView = (await admin('get', `/v1/admin/orders/${first}`).expect(200))
      .body as AdminOrder;
    expect(staffView.timeline.find((e) => e.toStatus === 'cancelled')).toMatchObject({
      actorType: 'customer',
      internalNote: 'Cancelled by the customer: I changed my mind',
    });

    // Once packed, the customer can't cancel any more.
    for (const to of ['confirmed', 'packed']) {
      const current = (await admin('get', `/v1/admin/orders/${second}`).expect(200))
        .body as AdminOrder;
      await admin('post', `/v1/admin/orders/${second}/status`)
        .send({ to, expectedVersion: current.version })
        .expect(200);
    }
    const late = await me(token, 'post', `/v1/me/orders/${second}/cancel`)
      .send({ reason: 'changed_mind', expectedStatus: 'confirmed' })
      .expect(409);
    expect(late.body.detail).toContain('WhatsApp');
  });

  it("never shows or cancels someone else's order", async () => {
    const mine = await register('Owner One', 'owner.one@example.test', '0311 1111111');
    const other = await register('Other Two', 'other.two@example.test', '0322 2222222');
    const number = await order(mine);
    await me(other, 'get', `/v1/me/orders/${number}`).expect(404);
    await me(other, 'post', `/v1/me/orders/${number}/cancel`)
      .send({ reason: 'other', expectedStatus: 'pending_confirmation' })
      .expect(404);
    const otherList = (await me(other, 'get', '/v1/me/orders').expect(200)).body as MyOrderList;
    expect(otherList.data).toEqual([]);
    // Signed-out visitors get nothing.
    await request(app.getHttpServer())
      .get('/v1/me/orders')
      .set('x-mm-bff-key', STOREFRONT_KEY)
      .expect(401);
  });

  it('saves addresses with one default at a time', async () => {
    const token = await register('Address Person', 'addr@example.test', '0333 3333333');
    const body = (cityId: string, extra: Record<string, unknown> = {}) => ({
      label: 'Home',
      fullName: 'Address Person',
      phone: '0333 3333333',
      cityId,
      area: 'Gulberg III',
      line1: 'House 12, Street 4',
      ...extra,
    });
    let list = (await me(token, 'post', '/v1/me/addresses').send(body(lahore)).expect(200))
      .body as MyAddressList;
    expect(list.data[0]).toMatchObject({ isDefault: true, city: 'Lahore', deliverable: true });

    list = (
      await me(token, 'post', '/v1/me/addresses')
        .send(body(karachi, { label: 'Ammi', isDefault: true }))
        .expect(200)
    ).body as MyAddressList;
    expect(list.data.map((a) => [a.label, a.isDefault])).toEqual([
      ['Ammi', true],
      ['Home', false],
    ]);

    const home = list.data.find((a) => a.label === 'Home')!;
    list = (await me(token, 'post', `/v1/me/addresses/${home.id}/default`).expect(200))
      .body as MyAddressList;
    expect(list.data[0]!.label).toBe('Home');

    list = (
      await me(token, 'put', `/v1/me/addresses/${home.id}`)
        .send(body(lahore, { area: 'Model Town' }))
        .expect(200)
    ).body as MyAddressList;
    expect(list.data.find((a) => a.id === home.id)).toMatchObject({
      area: 'Model Town',
      isDefault: true,
    });

    // Deleting the default promotes the other address.
    list = (await me(token, 'delete', `/v1/me/addresses/${home.id}`).expect(200))
      .body as MyAddressList;
    expect(list.data).toHaveLength(1);
    expect(list.data[0]).toMatchObject({ label: 'Ammi', isDefault: true });

    // Cities the store doesn't deliver to are refused; others' addresses are invisible.
    const shipping = (await admin('get', '/v1/admin/shipping').expect(200)).body as AdminShipping;
    const noZone = shipping.cities.find((city) => !city.zoneId);
    if (noZone) {
      const bad = await me(token, 'post', '/v1/me/addresses').send(body(noZone.id)).expect(400);
      expect(bad.body.errors[0].path).toBe('cityId');
    }
    const stranger = await register('Stranger', 'stranger@example.test', '0344 4444444');
    await me(stranger, 'delete', `/v1/me/addresses/${list.data[0]!.id}`).expect(404);
  });

  it('updates the profile and changes the password, signing out other devices', async () => {
    const token = await register('Profile Person', 'profile@example.test', '0355 5555555');
    const updated = (
      await me(token, 'patch', '/v1/me/profile')
        .send({ name: 'Profile P.', phone: '0355 5555556', marketingOptIn: true })
        .expect(200)
    ).body as MyProfile;
    expect(updated).toMatchObject({
      name: 'Profile P.',
      phone: '0355 5555556',
      marketingOptIn: true,
    });

    // A second device signed in with the old password.
    ip += 1;
    const login = await request(app.getHttpServer())
      .post('/v1/store/auth/login')
      .set('x-mm-bff-key', STOREFRONT_KEY)
      .set('x-mm-client-ip', `203.0.113.${ip}`)
      .send({ email: 'profile@example.test', password: 'a long enough password' })
      .expect(200);
    const otherDevice = (login.body as CustomerSessionResponse).tokens.accessToken;

    const wrong = await me(token, 'post', '/v1/me/password')
      .send({ currentPassword: 'not it', newPassword: 'another long password' })
      .expect(400);
    expect(wrong.body.errors[0].path).toBe('currentPassword');
    await me(token, 'post', '/v1/me/password')
      .send({ currentPassword: 'a long enough password', newPassword: 'another long password' })
      .expect(204);
    await me(token, 'get', '/v1/me/profile').expect(200);
    await me(otherDevice, 'get', '/v1/me/profile').expect(401);
  });

  it('keeps a wishlist of products', async () => {
    const token = await register('Wish Person', 'wish@example.test', '0366 6666666');
    const ids = (await me(token, 'put', `/v1/me/wishlist/${product.id}`).expect(200))
      .body as MyWishlistIds;
    expect(ids.productIds).toEqual([product.id]);
    await me(token, 'put', `/v1/me/wishlist/${product.id}`).expect(200); // twice is fine
    const list = (await me(token, 'get', '/v1/me/wishlist').expect(200)).body as MyWishlist;
    expect(list.data).toHaveLength(1);
    expect(list.data[0]).toMatchObject({ slug: product.slug, inStock: true });
    await me(token, 'put', `/v1/me/wishlist/${randomUUID()}`).expect(400);
    const removed = (await me(token, 'delete', `/v1/me/wishlist/${product.id}`).expect(200))
      .body as MyWishlistIds;
    expect(removed.productIds).toEqual([]);
  });
});
