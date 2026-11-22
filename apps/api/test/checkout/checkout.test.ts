import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type {
  AdminProduct,
  AdminShipping,
  CheckoutQuote,
  PlacedOrder,
  StoreCartWithToken,
  StoreOrder,
} from '@mm/contracts';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { RATE_LIMITER } from '../../src/common/rate-limit/rate-limiter';
import type { MemoryRateLimiter } from '../../src/common/rate-limit/rate-limiter';
import { DATABASE, type Database } from '../../src/database/database.module';
import { runMigrations } from '../../src/database/migrate';
import {
  blockedContacts,
  inventoryMovements,
  orderEvents,
  orders,
  productVariants,
  storeSettings,
} from '../../src/database/schema';
import { DEFAULT_SETTINGS } from '../../src/database/seeds/reference-data';
import { seedReference } from '../../src/database/seeds/seed-reference';
import { contactHash } from '../../src/modules/checkout/checkout.service';
import { adminWithToken } from '../helpers/admin-session';
import { createTempDatabase } from '../helpers/temp-database';
import { ADMIN_KEY, STOREFRONT_KEY, createTestApp } from '../helpers/test-app';

const available = inject('databaseAvailable');
const TOKEN = 'x-mm-cart-token';

describe.runIf(available)('cash-on-delivery checkout (PLAN §6.3, §7.1, §8.3)', () => {
  let app: NestExpressApplication;
  let db: Database;
  let drop: () => Promise<void>;
  let originalUrl: string | undefined;
  let owner: string;
  let customer: string;
  let rattle: AdminProduct;
  let romper: AdminProduct;
  let lahore: string;
  let sahiwal: string;

  const admin = (method: 'get' | 'post' | 'put', path: string) =>
    request(app.getHttpServer())
      [method](path)
      .set('x-mm-bff-key', ADMIN_KEY)
      .set('authorization', `Bearer ${owner}`);
  /** Storefront calls; each test shopper gets their own forwarded IP. */
  const store = (method: 'get' | 'post', path: string, token?: string, ip = '203.0.113.10') => {
    const call = request(app.getHttpServer())
      [method](path)
      .set('x-mm-bff-key', STOREFRONT_KEY)
      .set('x-mm-client-ip', ip);
    return token ? call.set(TOKEN, token) : call;
  };
  const contact = (phone = '0300 1112223') => ({
    name: 'Ayesha Khan',
    phone,
    email: 'ayesha@example.test',
  });
  const address = (cityId = lahore) => ({
    cityId,
    area: 'Gulberg III',
    line1: 'House 12, Street 4',
    landmark: 'Near the park',
    postalCode: '54000',
  });

  async function cartWith(variantId: string, quantity: number, ip?: string) {
    const cart = (
      await store('post', '/v1/store/cart/items', undefined, ip)
        .send({ variantId, quantity })
        .expect(200)
    ).body as StoreCartWithToken;
    return cart.token!;
  }
  async function quote(token: string, cityId?: string) {
    return (
      await store('post', '/v1/store/checkout/quote', token)
        .send(cityId ? { cityId } : {})
        .expect(200)
    ).body as CheckoutQuote;
  }
  const place = (
    token: string,
    body: Record<string, unknown>,
    key: string = randomUUID(),
    ip?: string,
  ) => store('post', '/v1/store/orders', token, ip).set('idempotency-key', key).send(body);
  const setCod = (changes: Record<string, unknown>) =>
    db
      .insert(storeSettings)
      .values({
        key: 'checkout.cod',
        value: { ...(DEFAULT_SETTINGS['checkout.cod'] as object), ...changes },
      })
      .onConflictDoUpdate({
        target: storeSettings.key,
        set: { value: { ...(DEFAULT_SETTINGS['checkout.cod'] as object), ...changes } },
      });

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
    db = app.get<Database>(DATABASE);
    await seedReference(db);
    owner = (await adminWithToken(app, 'owner')).token;

    const categories = (await admin('get', '/v1/admin/categories').expect(200)).body.data as Array<{
      id: string;
      path: string;
    }>;
    const toys = categories.find((c) => c.path === 'mini-world/toys-and-games')!.id;
    rattle = await product({
      title: 'Wooden rattle',
      primaryCategoryId: toys,
      variants: [{ sku: 'RATTLE-1', priceMinor: 850_00, initialStock: 40 }],
    });
    romper = await product({
      title: 'Cotton romper',
      primaryCategoryId: toys,
      variants: [{ sku: 'ROMPER-1', priceMinor: 1_600_00, initialStock: 3 }],
    });

    // Major cities deliver (Rs 200, free over Rs 3,000); the rest of Pakistan is still off.
    const shipping = (await admin('get', '/v1/admin/shipping').expect(200)).body as AdminShipping;
    const major = shipping.zones.find((zone) => zone.name === 'Major cities')!;
    await admin('put', `/v1/admin/shipping/zones/${major.id}`)
      .send({
        name: major.name,
        description: major.description,
        rate: {
          feeMinor: 200_00,
          freeOverMinor: 3_000_00,
          etaMinDays: 2,
          etaMaxDays: 4,
          isActive: true,
        },
      })
      .expect(200);
    lahore = shipping.cities.find((city) => city.name === 'Lahore')!.id;
    sahiwal = shipping.cities.find((city) => city.zoneId && city.zoneId !== major.id)!.id;

    const registered = await request(app.getHttpServer())
      .post('/v1/store/auth/register')
      .set('x-mm-bff-key', STOREFRONT_KEY)
      .send({
        name: 'Sana Shopper',
        email: 'sana.checkout@example.test',
        phone: '0321 5556667',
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

  beforeEach(async () => {
    (app.get(RATE_LIMITER) as MemoryRateLimiter).reset();
    await setCod({});
  });

  it('quotes delivery for the chosen city, free over the threshold', async () => {
    const token = await cartWith(rattle.variants[0]!.id, 2);
    const plain = await quote(token);
    expect(plain).toMatchObject({ subtotalMinor: 1_700_00, delivery: null, problems: [] });

    const toLahore = await quote(token, lahore);
    expect(toLahore.delivery).toMatchObject({
      cityName: 'Lahore',
      available: true,
      feeMinor: 200_00,
      etaMinDays: 2,
      etaMaxDays: 4,
    });
    expect(toLahore.totalMinor).toBe(1_900_00);

    await store('post', '/v1/store/cart/items', token)
      .send({ variantId: rattle.variants[0]!.id, quantity: 2 })
      .expect(200);
    const free = await quote(token, lahore);
    expect(free.delivery?.feeMinor).toBe(0);
    expect(free.totalMinor).toBe(3_400_00);

    const elsewhere = await quote(token, sahiwal);
    expect(elsewhere.delivery?.available).toBe(false);
    expect(elsewhere.problems.map((p) => p.code)).toEqual(['SHIPPING_UNAVAILABLE']);
    await store('post', '/v1/store/checkout/quote', token)
      .send({ cityId: randomUUID() })
      .expect(400);
  });

  it('places a guest order once, takes the stock and empties the cart', async () => {
    const token = await cartWith(romper.variants[0]!.id, 1);
    const total = (await quote(token, lahore)).totalMinor;
    expect(total).toBe(1_800_00);
    const body = {
      contact: contact(),
      address: address(),
      note: 'Please call before coming',
      expectedTotalMinor: total,
    };

    const changed = await place(token, { ...body, expectedTotalMinor: 1_700_00 }).expect(409);
    expect(changed.body).toMatchObject({ code: 'PRICE_CHANGED' });
    expect(changed.body.detail).toContain('Rs 1,800');

    const key = randomUUID();
    const placed = (await place(token, body, key).expect(201)).body as PlacedOrder;
    expect(placed.orderNumber).toMatch(/^MM-\d{5,}$/);
    expect(placed.totalMinor).toBe(1_800_00);

    // A retry (double tap, flaky network) returns the same order rather than a second one.
    const again = (await place(token, body, key).expect(201)).body as PlacedOrder;
    expect(again).toEqual(placed);

    const [variant] = await db
      .select({ stock: productVariants.stockOnHand })
      .from(productVariants)
      .where(eq(productVariants.id, romper.variants[0]!.id));
    expect(variant!.stock).toBe(2);
    const movements = await db
      .select()
      .from(inventoryMovements)
      .where(
        and(
          eq(inventoryMovements.variantId, romper.variants[0]!.id),
          eq(inventoryMovements.reason, 'order_placed'),
        ),
      );
    expect(movements).toEqual([expect.objectContaining({ delta: -1, stockAfter: 2 })]);
    await store('get', '/v1/store/cart', token).expect(404);

    const [order] = await db
      .select()
      .from(orders)
      .where(eq(orders.orderNumber, placed.orderNumber));
    expect(order).toMatchObject({
      status: 'pending_confirmation',
      phoneE164: '+923001112223',
      subtotalMinor: 1_600_00,
      shippingMinor: 200_00,
      totalMinor: 1_800_00,
      customerNote: 'Please call before coming',
      riskFlags: ['first_order'],
    });
    expect(order!.shippingAddress).toMatchObject({ city: 'Lahore', region: 'Punjab' });
    const events = await db
      .select()
      .from(orderEvents)
      .where(eq(orderEvents.orderId, order!.id))
      .orderBy(orderEvents.createdAt);
    expect(events[0]).toMatchObject({ type: 'created', toStatus: 'pending_confirmation' });
    // "We got your order" is queued with the order and sent right after the response.
    expect(events.map((event) => event.type)).toEqual(
      expect.arrayContaining(['created', 'email_queued']),
    );

    // The thank-you page needs the token; tracking needs the phone (any way of typing it).
    const confirmation = (
      await store('post', '/v1/store/orders/confirmation')
        .send({ orderNumber: placed.orderNumber, token: placed.confirmationToken })
        .expect(200)
    ).body as StoreOrder;
    expect(confirmation).toMatchObject({
      status: 'pending_confirmation',
      totalMinor: 1_800_00,
      delivery: { city: 'Lahore', etaMinDays: 2, address: { area: 'Gulberg III' } },
      lines: [expect.objectContaining({ title: 'Cotton romper', quantity: 1 })],
    });
    await store('post', '/v1/store/orders/confirmation')
      .send({ orderNumber: placed.orderNumber, token: 'f'.repeat(64) })
      .expect(404);

    const tracked = (
      await store('post', '/v1/store/orders/lookup')
        .send({ orderNumber: placed.orderNumber.toLowerCase(), phone: '+92 300 1112223' })
        .expect(200)
    ).body as StoreOrder;
    expect(tracked.delivery.address).toBeNull();
    expect(tracked.timeline.map((step) => step.status)).toEqual(['pending_confirmation']);
    await store('post', '/v1/store/orders/lookup')
      .send({ orderNumber: placed.orderNumber, phone: '0300 9999999' })
      .expect(404);
  });

  it('never sells more than there is, however many shoppers try at once', async () => {
    const left = (
      await db
        .select({ stock: productVariants.stockOnHand })
        .from(productVariants)
        .where(eq(productVariants.id, romper.variants[0]!.id))
    )[0]!.stock;
    const shoppers = await Promise.all(
      Array.from({ length: left + 6 }, async (_, index) => {
        const ip = `198.51.100.${index + 1}`;
        const token = await cartWith(romper.variants[0]!.id, 1, ip);
        return { token, ip, total: (await quote(token, lahore)).totalMinor };
      }),
    );
    const results = await Promise.all(
      shoppers.map((shopper, index) =>
        place(
          shopper.token,
          {
            contact: contact(`0333 44455${String(index).padStart(2, '0')}`),
            address: address(),
            expectedTotalMinor: shopper.total,
          },
          randomUUID(),
          shopper.ip,
        ),
      ),
    );
    const statuses = results.map((result) => result.status);
    expect(statuses.filter((status) => status === 201)).toHaveLength(left);
    expect(statuses.filter((status) => status === 409)).toHaveLength(6);
    const [variant] = await db
      .select({ stock: productVariants.stockOnHand })
      .from(productVariants)
      .where(eq(productVariants.id, romper.variants[0]!.id));
    expect(variant!.stock).toBe(0);
  });

  it('applies the cash-on-delivery rules', async () => {
    const body = (token: string, total: number, phone?: string) => ({
      contact: contact(phone),
      address: address(),
      expectedTotalMinor: total,
    });

    await setCod({ maxOrderMinor: 1_000_00 });
    const big = await cartWith(rattle.variants[0]!.id, 2);
    const bigQuote = await quote(big, lahore);
    expect(bigQuote.problems.map((p) => p.code)).toEqual(['COD_LIMIT_EXCEEDED']);
    expect((await place(big, body(big, bigQuote.totalMinor)).expect(422)).body.code).toBe(
      'COD_LIMIT_EXCEEDED',
    );
    await setCod({});

    await db.insert(blockedContacts).values({
      type: 'phone',
      valueHash: contactHash('+923007770000'),
      reason: 'Refused three deliveries',
    });
    const blocked = await cartWith(rattle.variants[0]!.id, 1);
    const blockedTotal = (await quote(blocked, lahore)).totalMinor;
    expect(
      (await place(blocked, body(blocked, blockedTotal, '0300 7770000')).expect(403)).body.code,
    ).toBe('COD_BLOCKED');

    await setCod({ maxOpenOrdersPerPhone: 1 });
    const first = await cartWith(rattle.variants[0]!.id, 1);
    await place(first, body(first, (await quote(first, lahore)).totalMinor, '0300 8880000')).expect(
      201,
    );
    const second = await cartWith(rattle.variants[0]!.id, 1);
    const tooMany = await place(
      second,
      body(second, (await quote(second, lahore)).totalMinor, '0300 8880000'),
    ).expect(422);
    expect(tooMany.body.code).toBe('TOO_MANY_OPEN_ORDERS');

    const far = await cartWith(rattle.variants[0]!.id, 1);
    const farBody = { ...body(far, 850_00, '0300 6660000'), address: address(sahiwal) };
    expect((await place(far, farBody).expect(422)).body.code).toBe('SHIPPING_UNAVAILABLE');
    // Five attempts in ten minutes from one connection is the limit (docs/PLAN.md §10.5).
    expect((await place(far, body(far, 1_050_00, '0300 6660000')).expect(429)).body.code).toBe(
      'RATE_LIMITED',
    );
    await place(far, body(far, 1_050_00, '0300 6660000'), 'short', '203.0.113.99').expect(400);
  });

  it("checks out a signed-in customer's cart and flags a repeat order", async () => {
    const me = (method: 'post', path: string) =>
      request(app.getHttpServer())
        [method](path)
        .set('x-mm-bff-key', STOREFRONT_KEY)
        .set('authorization', `Bearer ${customer}`);
    const order = async () => {
      await me('post', '/v1/me/cart/items')
        .send({ variantId: rattle.variants[0]!.id, quantity: 1 })
        .expect(200);
      const priced = (
        await me('post', '/v1/me/checkout/quote').send({ cityId: lahore }).expect(200)
      ).body as CheckoutQuote;
      return (
        await me('post', '/v1/me/orders')
          .set('idempotency-key', randomUUID())
          .send({
            contact: contact('0321 5556667'),
            address: address(),
            expectedTotalMinor: priced.totalMinor,
          })
          .expect(201)
      ).body as PlacedOrder;
    };
    const firstOrder = await order();
    const secondOrder = await order();
    const [first] = await db
      .select()
      .from(orders)
      .where(eq(orders.orderNumber, firstOrder.orderNumber));
    const [second] = await db
      .select()
      .from(orders)
      .where(eq(orders.orderNumber, secondOrder.orderNumber));
    expect(first!.customerId).not.toBeNull();
    expect(first!.riskFlags).toEqual(['first_order']);
    expect(second!.riskFlags).toEqual(['possible_duplicate']);
  });
});
