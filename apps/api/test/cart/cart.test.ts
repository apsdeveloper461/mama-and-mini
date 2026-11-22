import type { NestExpressApplication } from '@nestjs/platform-express';
import type { AdminProduct, StoreCart, StoreCartWithToken } from '@mm/contracts';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { RATE_LIMITER } from '../../src/common/rate-limit/rate-limiter';
import type { MemoryRateLimiter } from '../../src/common/rate-limit/rate-limiter';
import { DATABASE, type Database } from '../../src/database/database.module';
import { runMigrations } from '../../src/database/migrate';
import { seedReference } from '../../src/database/seeds/seed-reference';
import { adminWithToken } from '../helpers/admin-session';
import { createTempDatabase } from '../helpers/temp-database';
import { ADMIN_KEY, STOREFRONT_KEY, createTestApp } from '../helpers/test-app';

const available = inject('databaseAvailable');
const TOKEN = 'x-mm-cart-token';

describe.runIf(available)('cart (PLAN §5.4, §9.2)', () => {
  let app: NestExpressApplication;
  let drop: () => Promise<void>;
  let originalUrl: string | undefined;
  let owner: string;
  let customer: string;
  let rattle: AdminProduct;
  let romper: AdminProduct;

  const admin = (method: 'get' | 'post' | 'put', path: string) =>
    request(app.getHttpServer())
      [method](path)
      .set('x-mm-bff-key', ADMIN_KEY)
      .set('authorization', `Bearer ${owner}`);
  const store = (method: 'get' | 'post' | 'patch' | 'delete', path: string, token?: string) => {
    const call = request(app.getHttpServer())[method](path).set('x-mm-bff-key', STOREFRONT_KEY);
    return token ? call.set(TOKEN, token) : call;
  };
  const me = (method: 'get' | 'post' | 'patch' | 'delete', path: string) =>
    request(app.getHttpServer())
      [method](path)
      .set('x-mm-bff-key', STOREFRONT_KEY)
      .set('authorization', `Bearer ${customer}`);

  async function product(input: Record<string, unknown>): Promise<AdminProduct> {
    const created = (await admin('post', '/v1/admin/products').send(input).expect(201))
      .body as AdminProduct;
    return (
      await admin('post', `/v1/admin/products/${created.id}/publish`)
        .send({ expectedVersion: created.version })
        .expect(200)
    ).body as AdminProduct;
  }

  beforeAll(async () => {
    const temp = await createTempDatabase();
    drop = temp.drop;
    await runMigrations(temp.url);
    originalUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = temp.url;
    app = await createTestApp();
    await seedReference(app.get<Database>(DATABASE));
    owner = (await adminWithToken(app, 'owner')).token;
    const categories = (await admin('get', '/v1/admin/categories').expect(200)).body.data as Array<{
      id: string;
      path: string;
    }>;
    const toys = categories.find((c) => c.path === 'mini-world/toys-and-games')!.id;
    rattle = await product({
      title: 'Wooden rattle',
      primaryCategoryId: toys,
      variants: [{ sku: 'RATTLE-1', priceMinor: 850_00, salePriceMinor: 700_00, initialStock: 3 }],
    });
    romper = await product({
      title: 'Cotton romper',
      primaryCategoryId: toys,
      options: [{ name: 'Size', values: ['0-3M', '3-6M'] }],
      variants: [
        { sku: 'ROMPER-S', priceMinor: 1_200_00, optionValues: { Size: '0-3M' }, initialStock: 5 },
        { sku: 'ROMPER-M', priceMinor: 1_400_00, optionValues: { Size: '3-6M' }, initialStock: 0 },
      ],
    });
    const registered = await request(app.getHttpServer())
      .post('/v1/store/auth/register')
      .set('x-mm-bff-key', STOREFRONT_KEY)
      .send({
        name: 'Sana Shopper',
        email: 'sana.cart@example.test',
        phone: '0300 7654321',
        password: 'a long enough password',
      })
      .expect(201);
    customer = registered.body.tokens.accessToken;
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    process.env.DATABASE_URL = originalUrl;
    await drop?.();
  });

  beforeEach(() => {
    (app.get(RATE_LIMITER) as MemoryRateLimiter).reset();
  });

  it("creates a guest's cart on the first add and prices it with today's prices", async () => {
    const first = (
      await store('post', '/v1/store/cart/items')
        .send({ variantId: rattle.variants[0]!.id, quantity: 2 })
        .expect(200)
    ).body as StoreCartWithToken;
    expect(first.token).toMatch(/^[\w-]{40,}$/);
    expect(first).toMatchObject({ itemCount: 2, subtotalMinor: 1_400_00, hasIssues: false });
    expect(first.lines[0]).toMatchObject({
      title: 'Wooden rattle',
      variantTitle: null,
      unitPriceMinor: 700_00,
      compareAtMinor: 850_00,
      status: 'ok',
    });

    const again = (
      await store('post', '/v1/store/cart/items', first.token)
        .send({ variantId: romper.variants[0]!.id, quantity: 1 })
        .expect(200)
    ).body as StoreCartWithToken;
    expect(again.token).toBeUndefined();
    expect(again.itemCount).toBe(3);
    expect(again.lines[1]).toMatchObject({ title: 'Cotton romper', variantTitle: '0-3M' });

    const read = (await store('get', '/v1/store/cart', first.token).expect(200)).body as StoreCart;
    expect(read.subtotalMinor).toBe(1_400_00 + 1_200_00);
    await store('get', '/v1/store/cart', 'not-a-real-cart-token-0123456789').expect(404);
    await store('get', '/v1/store/cart').expect(404);
  });

  it('never promises more than is in stock', async () => {
    const { token } = (
      await store('post', '/v1/store/cart/items')
        .send({ variantId: rattle.variants[0]!.id, quantity: 3 })
        .expect(200)
    ).body as StoreCartWithToken;
    const tooMany = await store('post', '/v1/store/cart/items', token)
      .send({ variantId: rattle.variants[0]!.id, quantity: 1 })
      .expect(409);
    expect(tooMany.body).toMatchObject({ code: 'OUT_OF_STOCK' });
    expect(tooMany.body.detail).toBe('Only 3 left, and 3 are already in your cart.');
    await store('post', '/v1/store/cart/items', token)
      .send({ variantId: romper.variants[1]!.id, quantity: 1 })
      .expect(409);
    await store('post', '/v1/store/cart/items', token)
      .send({ variantId: rattle.variants[0]!.id, quantity: 11 })
      .expect(400);

    // Stock drops after it was added: the cart says so and only counts what can be bought.
    await admin('post', `/v1/admin/inventory/${rattle.variants[0]!.id}/adjustments`)
      .send({ reason: 'damage', delta: -2, note: 'Cracked in the warehouse' })
      .expect(201);
    const reduced = (await store('get', '/v1/store/cart', token).expect(200)).body as StoreCart;
    expect(reduced.lines[0]).toMatchObject({ quantity: 3, available: 1, status: 'reduced' });
    expect(reduced).toMatchObject({ itemCount: 1, subtotalMinor: 700_00, hasIssues: true });

    // Lowering the quantity always works; raising it past stock does not.
    const fixed = (
      await store('patch', `/v1/store/cart/items/${rattle.variants[0]!.id}`, token)
        .send({ quantity: 1 })
        .expect(200)
    ).body as StoreCart;
    expect(fixed.hasIssues).toBe(false);
    await store('patch', `/v1/store/cart/items/${rattle.variants[0]!.id}`, token)
      .send({ quantity: 2 })
      .expect(409);

    const emptied = (
      await store('delete', `/v1/store/cart/items/${rattle.variants[0]!.id}`, token).expect(200)
    ).body as StoreCart;
    expect(emptied.lines).toEqual([]);

    await admin('post', `/v1/admin/inventory/${rattle.variants[0]!.id}/adjustments`)
      .send({ reason: 'manual_restock', delta: 5, note: 'New delivery' })
      .expect(201);
  });

  it('marks items that stop being sold', async () => {
    const { token } = (
      await store('post', '/v1/store/cart/items')
        .send({ variantId: romper.variants[0]!.id, quantity: 1 })
        .expect(200)
    ).body as StoreCartWithToken;
    const current = (await admin('get', `/v1/admin/products/${romper.id}`).expect(200))
      .body as AdminProduct;
    await admin('post', `/v1/admin/products/${romper.id}/archive`)
      .send({ expectedVersion: current.version })
      .expect(200);
    const cart = (await store('get', '/v1/store/cart', token).expect(200)).body as StoreCart;
    expect(cart.lines[0]).toMatchObject({ status: 'unavailable', available: 0, lineTotalMinor: 0 });
    expect(cart.itemCount).toBe(0);

    const archived = (await admin('get', `/v1/admin/products/${romper.id}`).expect(200))
      .body as AdminProduct;
    await admin('post', `/v1/admin/products/${romper.id}/restore`)
      .send({ expectedVersion: archived.version })
      .expect(200);
    const draft = (await admin('get', `/v1/admin/products/${romper.id}`).expect(200))
      .body as AdminProduct;
    await admin('post', `/v1/admin/products/${romper.id}/publish`)
      .send({ expectedVersion: draft.version })
      .expect(200);
  });

  it("keeps a customer's cart with their account and merges a guest cart at sign-in", async () => {
    expect((await me('get', '/v1/me/cart').expect(200)).body).toMatchObject({ lines: [] });
    await me('post', '/v1/me/cart/items')
      .send({ variantId: rattle.variants[0]!.id, quantity: 1 })
      .expect(200);

    const guest = (
      await store('post', '/v1/store/cart/items')
        .send({ variantId: rattle.variants[0]!.id, quantity: 2 })
        .expect(200)
    ).body as StoreCartWithToken;
    await store('post', '/v1/store/cart/items', guest.token)
      .send({ variantId: romper.variants[0]!.id, quantity: 1 })
      .expect(200);

    const merged = (await me('post', '/v1/me/cart/merge').send({ token: guest.token }).expect(200))
      .body as StoreCart;
    expect(merged.lines.map((line) => [line.title, line.quantity])).toEqual([
      ['Wooden rattle', 3],
      ['Cotton romper', 1],
    ]);
    // The guest cart is gone; merging it again changes nothing.
    await store('get', '/v1/store/cart', guest.token).expect(404);
    const again = (await me('post', '/v1/me/cart/merge').send({ token: guest.token }).expect(200))
      .body as StoreCart;
    expect(again.itemCount).toBe(4);

    // Customer routes need a customer; guest tokens can't reach them.
    await store('get', '/v1/me/cart', guest.token).expect(401);
  });
});
