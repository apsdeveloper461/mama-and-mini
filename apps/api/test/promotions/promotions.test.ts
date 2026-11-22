import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type {
  AdminOrder,
  AdminProduct,
  AdminPromo,
  AdminPromoList,
  AdminPromoRedemptions,
  AdminShipping,
  CheckoutQuote,
  PlacedOrder,
  StoreCartWithToken,
} from '@mm/contracts';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { RATE_LIMITER } from '../../src/common/rate-limit/rate-limiter';
import type { MemoryRateLimiter } from '../../src/common/rate-limit/rate-limiter';
import { DATABASE, type Database } from '../../src/database/database.module';
import { runMigrations } from '../../src/database/migrate';
import { orders, promoCodes, promoRedemptions } from '../../src/database/schema';
import { seedReference } from '../../src/database/seeds/seed-reference';
import {
  endOfDayPK,
  evaluatePromo,
  startOfDayPK,
  type PromoRow,
} from '../../src/modules/promotions/promo-engine';
import { adminWithToken } from '../helpers/admin-session';
import { createTempDatabase } from '../helpers/temp-database';
import { ADMIN_KEY, STOREFRONT_KEY, createTestApp } from '../helpers/test-app';

const available = inject('databaseAvailable');
const TOKEN = 'x-mm-cart-token';

describe('promo rules (PLAN §6.5)', () => {
  const now = new Date('2026-12-01T10:00:00Z');
  const promo = (changes: Partial<PromoRow>): PromoRow => ({
    id: randomUUID(),
    code: 'SAVE10',
    description: null,
    type: 'percentage',
    value: 10,
    maxDiscountMinor: null,
    minSubtotalMinor: 0,
    startsAt: null,
    endsAt: null,
    maxUses: null,
    usedCount: 0,
    perCustomerLimit: 1,
    firstOrderOnly: false,
    excludeSaleItems: false,
    isActive: true,
    version: 1,
    createdBy: null,
    createdAt: now,
    updatedAt: now,
    ...changes,
  });
  const none = { include: [], exclude: [] };
  const line = (rupees: number, extra: { onSale?: boolean; paths?: string[] } = {}) => ({
    lineTotalMinor: rupees * 100,
    onSale: extra.onSale ?? false,
    categoryPaths: extra.paths ?? ['mini-world/toys-and-games'],
  });

  it('rounds percentages half-up to the rupee and applies the cap', () => {
    // 10% of Rs 1,235 is Rs 123.50 → Rs 124.
    expect(evaluatePromo(promo({}), none, [line(1_235)], null, now)).toEqual({
      ok: true,
      discountMinor: 124_00,
      freeDelivery: false,
    });
    expect(
      evaluatePromo(promo({ maxDiscountMinor: 100_00 }), none, [line(1_235)], null, now),
    ).toMatchObject({ discountMinor: 100_00 });
  });

  it('never takes off more than the items it applies to', () => {
    const fixed = promo({ type: 'fixed', value: 500_00 });
    expect(evaluatePromo(fixed, none, [line(300)], null, now)).toMatchObject({
      discountMinor: 300_00,
    });
  });

  it('says how much more to add, and which items count', () => {
    const minimum = evaluatePromo(
      promo({ minSubtotalMinor: 2_000_00 }),
      none,
      [line(1_550)],
      null,
      now,
    );
    expect(minimum).toEqual({
      ok: false,
      problem: { code: 'PROMO_MIN_SUBTOTAL', message: 'Add Rs 450 more to use SAVE10.' },
    });

    const noSale = promo({ excludeSaleItems: true });
    expect(
      evaluatePromo(noSale, none, [line(1_000, { onSale: true }), line(500)], null, now),
    ).toMatchObject({ discountMinor: 50_00 });
    expect(evaluatePromo(noSale, none, [line(1_000, { onSale: true })], null, now)).toMatchObject({
      ok: false,
      problem: { code: 'PROMO_NOT_ELIGIBLE' },
    });

    // A parent category includes everything below it; a look-alike path doesn't count.
    const toys = { include: ['mini-world'], exclude: [] };
    expect(
      evaluatePromo(
        promo({}),
        toys,
        [line(1_000), line(1_000, { paths: ['mini-worldwide'] })],
        null,
        now,
      ),
    ).toMatchObject({ discountMinor: 100_00 });
    const notToys = { include: [], exclude: ['mini-world/toys-and-games'] };
    expect(evaluatePromo(promo({}), notToys, [line(1_000)], null, now)).toMatchObject({
      ok: false,
    });
  });

  it('works whole days in Pakistan time', () => {
    expect(startOfDayPK('2026-12-01').toISOString()).toBe('2026-11-30T19:00:00.000Z');
    expect(endOfDayPK('2026-12-01').toISOString()).toBe('2026-12-01T19:00:00.000Z');
    const later = promo({ startsAt: startOfDayPK('2026-12-05') });
    expect(evaluatePromo(later, none, [line(1_000)], null, now)).toMatchObject({
      problem: { code: 'PROMO_NOT_STARTED', message: 'SAVE10 starts on 5 Dec 2026.' },
    });
    const ended = promo({ endsAt: endOfDayPK('2026-11-30') });
    expect(evaluatePromo(ended, none, [line(1_000)], null, now)).toMatchObject({
      problem: { code: 'PROMO_EXPIRED' },
    });
  });

  it('free delivery takes off the delivery fee', () => {
    expect(
      evaluatePromo(promo({ type: 'free_shipping', value: 0 }), none, [line(500)], 200_00, now),
    ).toEqual({ ok: true, discountMinor: 200_00, freeDelivery: true });
  });
});

describe.runIf(available)('promo codes at checkout (PLAN §6.5)', () => {
  let app: NestExpressApplication;
  let db: Database;
  let drop: () => Promise<void>;
  let originalUrl: string | undefined;
  let owner: string;
  let viewer: string;
  let rattle: AdminProduct;
  let lahore: string;
  let toysCategory: string;
  let babyCareCategory: string;
  let ipCounter = 0;

  const admin = (method: 'get' | 'post' | 'put', path: string, token = owner) =>
    request(app.getHttpServer())
      [method](path)
      .set('x-mm-bff-key', ADMIN_KEY)
      .set('authorization', `Bearer ${token}`);
  const nextIp = () => `203.0.113.${(ipCounter += 1)}`;
  const store = (
    method: 'get' | 'post' | 'put' | 'delete',
    path: string,
    token?: string,
    ip = '203.0.113.200',
  ) => {
    const call = request(app.getHttpServer())
      [method](path)
      .set('x-mm-bff-key', STOREFRONT_KEY)
      .set('x-mm-client-ip', ip);
    return token ? call.set(TOKEN, token) : call;
  };
  async function cartWith(quantity: number) {
    const cart = (
      await store('post', '/v1/store/cart/items')
        .send({ variantId: rattle.variants[0]!.id, quantity })
        .expect(200)
    ).body as StoreCartWithToken;
    return cart.token!;
  }
  const apply = (token: string, code: string) =>
    store('put', '/v1/store/cart/promo', token).send({ code });
  const quote = async (token: string) =>
    (await store('post', '/v1/store/checkout/quote', token).send({ cityId: lahore }).expect(200))
      .body as CheckoutQuote;
  const place = (token: string, phone: string, expectedTotalMinor: number) =>
    store('post', '/v1/store/orders', token, nextIp())
      .set('idempotency-key', randomUUID())
      .send({
        contact: { name: 'Hina Malik', phone, email: `${phone.replace(/\D/g, '')}@example.test` },
        address: { cityId: lahore, area: 'Gulberg III', line1: 'House 12, Street 4' },
        expectedTotalMinor,
      });
  async function createPromo(input: Record<string, unknown>) {
    return (await admin('post', '/v1/admin/promo-codes').send(input).expect(201))
      .body as AdminPromo;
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
    viewer = (await adminWithToken(app, 'viewer')).token;

    const categories = (await admin('get', '/v1/admin/categories').expect(200)).body.data as Array<{
      id: string;
      path: string;
    }>;
    toysCategory = categories.find((c) => c.path === 'mini-world/toys-and-games')!.id;
    babyCareCategory = categories.find((c) => c.path === 'mini-world/baby-care')!.id;
    const created = (
      await admin('post', '/v1/admin/products')
        .send({
          title: 'Wooden rattle',
          primaryCategoryId: toysCategory,
          variants: [{ sku: 'PROMO-RATTLE', priceMinor: 1_000_00, initialStock: 80 }],
        })
        .expect(201)
    ).body as AdminProduct;
    rattle = (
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
          freeOverMinor: 10_000_00,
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
  });

  beforeEach(() => {
    (app.get(RATE_LIMITER) as MemoryRateLimiter).reset();
  });

  it('lets staff create, list and change codes, with clear errors', async () => {
    const promo = await createPromo({
      code: 'eid15',
      description: 'Eid newsletter',
      type: 'percentage',
      value: 15,
      maxDiscountMinor: 500_00,
      minSubtotalMinor: 2_000_00,
      endsOn: '2099-12-30',
    });
    expect(promo).toMatchObject({
      code: 'EID15',
      status: 'active',
      endsOn: '2099-12-30',
      summary:
        '15% off orders over Rs 2,000, up to Rs 500 off, one use per customer, until 30 Dec 2099',
    });

    const tooMuch = await admin('post', '/v1/admin/promo-codes')
      .send({ code: 'HALFPLUS', type: 'percentage', value: 95 })
      .expect(400);
    expect(tooMuch.body.errors[0]).toMatchObject({ path: 'value' });
    const taken = await admin('post', '/v1/admin/promo-codes')
      .send({ code: 'Eid15', type: 'fixed', value: 100_00 })
      .expect(409);
    expect(taken.body.errors[0]).toMatchObject({ path: 'code' });
    await admin('post', '/v1/admin/promo-codes', viewer)
      .send({ code: 'NOPE', type: 'fixed', value: 100_00 })
      .expect(403);
    await admin('get', '/v1/admin/promo-codes', viewer).expect(200);

    const later = await createPromo({
      code: 'NEWYEAR',
      type: 'fixed',
      value: 300_00,
      startsOn: '2099-01-01',
    });
    expect(later.status).toBe('scheduled');
    const scheduled = (await admin('get', '/v1/admin/promo-codes?status=scheduled').expect(200))
      .body as AdminPromoList;
    expect(scheduled.data.map((p) => p.code)).toEqual(['NEWYEAR']);

    const off = (
      await admin('put', `/v1/admin/promo-codes/${promo.id}`)
        .send({
          promo: { code: 'EID15', type: 'percentage', value: 15, isActive: false },
          version: promo.version,
        })
        .expect(200)
    ).body as AdminPromo;
    expect(off).toMatchObject({ status: 'disabled', version: 2, maxDiscountMinor: null });
    await admin('put', `/v1/admin/promo-codes/${promo.id}`)
      .send({ promo: { code: 'EID15', type: 'percentage', value: 20 }, version: promo.version })
      .expect(409);
  });

  it('applies a code to the cart, explains when it stops applying, and redeems it once', async () => {
    const promo = await createPromo({
      code: 'SAVE10',
      type: 'percentage',
      value: 10,
      minSubtotalMinor: 1_500_00,
    });
    const token = await cartWith(2);

    const unknown = await apply(token, 'NOSUCHCODE').expect(422);
    expect(unknown.body).toMatchObject({ code: 'PROMO_NOT_FOUND' });
    expect(unknown.body.errors[0]).toMatchObject({ path: 'promoCode' });
    await apply(token, 'eid15').expect(422); // turned off: looks the same as unknown

    expect((await apply(token, ' save10 ').expect(200)).body).toEqual({ code: 'SAVE10' });
    const priced = await quote(token);
    expect(priced).toMatchObject({
      subtotalMinor: 2_000_00,
      discountMinor: 200_00,
      totalMinor: 2_000_00, // Rs 2,000 − Rs 200 + Rs 200 delivery
      promo: { code: 'SAVE10', discountMinor: 200_00, problem: null },
    });

    // Down to one item: the code stays but takes nothing off, and says why.
    await request(app.getHttpServer())
      .patch(`/v1/store/cart/items/${rattle.variants[0]!.id}`)
      .set('x-mm-bff-key', STOREFRONT_KEY)
      .set(TOKEN, token)
      .send({ quantity: 1 })
      .expect(200);
    const short = await quote(token);
    expect(short).toMatchObject({
      discountMinor: 0,
      totalMinor: 1_200_00,
      promo: { code: 'SAVE10', discountMinor: 0, problem: 'Add Rs 500 more to use SAVE10.' },
    });

    await request(app.getHttpServer())
      .patch(`/v1/store/cart/items/${rattle.variants[0]!.id}`)
      .set('x-mm-bff-key', STOREFRONT_KEY)
      .set(TOKEN, token)
      .send({ quantity: 2 })
      .expect(200);
    const placed = (await place(token, '0300 7001001', 2_000_00).expect(201)).body as PlacedOrder;
    const [order] = await db
      .select()
      .from(orders)
      .where(eq(orders.orderNumber, placed.orderNumber));
    expect(order).toMatchObject({
      subtotalMinor: 2_000_00,
      discountMinor: 200_00,
      shippingMinor: 200_00,
      totalMinor: 2_000_00,
      promoCodeId: promo.id,
    });
    const adminOrder = (await admin('get', `/v1/admin/orders/${placed.orderNumber}`).expect(200))
      .body as AdminOrder;
    expect(adminOrder.promoCode).toBe('SAVE10');

    // Same phone again, as a new guest: already used.
    const again = await cartWith(2);
    await apply(again, 'SAVE10').expect(200);
    const reused = await place(again, '0300 7001001', 2_000_00).expect(422);
    expect(reused.body).toMatchObject({
      code: 'PROMO_ALREADY_USED',
      detail: "You've already used SAVE10. Remove it to place your order.",
    });

    // Cancelling gives the use back, and the code can be used again.
    await admin('post', `/v1/admin/orders/${placed.orderNumber}/status`)
      .send({
        to: 'cancelled',
        expectedVersion: order!.version,
        note: 'Customer changed their mind',
      })
      .expect(200);
    const [released] = await db.select().from(promoCodes).where(eq(promoCodes.id, promo.id));
    expect(released!.usedCount).toBe(0);
    await place(again, '0300 7001001', 2_000_00).expect(201);

    const used = (await admin('get', `/v1/admin/promo-codes/${promo.id}/redemptions`).expect(200))
      .body as AdminPromoRedemptions;
    expect(used.data.map((r) => r.released)).toEqual([false, true]);
    const view = (await admin('get', `/v1/admin/promo-codes/${promo.id}`).expect(200))
      .body as AdminPromo;
    expect(view).toMatchObject({ usedCount: 1, discountGivenMinor: 200_00 });
  });

  it('never redeems a limited code more often than allowed, however many order at once', async () => {
    await createPromo({ code: 'FIRST2', type: 'fixed', value: 100_00, maxUses: 2 });
    const carts = await Promise.all(Array.from({ length: 6 }, () => cartWith(1)));
    for (const token of carts) await apply(token, 'FIRST2').expect(200);
    const results = await Promise.all(
      carts.map((token, index) => place(token, `0301 55500${10 + index}`, 1_100_00)),
    );
    const statuses = results.map((result) => result.status).sort();
    expect(statuses).toEqual([201, 201, 422, 422, 422, 422]);
    expect(
      results.filter((r) => r.status === 422).every((r) => r.body.code === 'PROMO_USAGE_LIMIT'),
    ).toBe(true);
    const [promo] = await db.select().from(promoCodes).where(eq(promoCodes.code, 'FIRST2'));
    expect(promo!.usedCount).toBe(2);
    const redeemed = await db
      .select()
      .from(promoRedemptions)
      .where(eq(promoRedemptions.promoId, promo!.id));
    expect(redeemed).toHaveLength(2);
  });

  it('handles free delivery, first-order-only and category codes', async () => {
    await createPromo({ code: 'FREESHIP', type: 'free_shipping' });
    const token = await cartWith(1);
    await apply(token, 'FREESHIP').expect(200);
    const free = await quote(token);
    expect(free).toMatchObject({
      delivery: { feeMinor: 200_00 },
      discountMinor: 200_00,
      totalMinor: 1_000_00,
      promo: { freeDelivery: true },
    });

    await createPromo({ code: 'WELCOME', type: 'fixed', value: 150_00, firstOrderOnly: true });
    const repeat = await cartWith(1);
    await apply(repeat, 'WELCOME').expect(200);
    // This phone ordered in the previous test.
    const refused = await place(repeat, '0300 7001001', 1_050_00).expect(422);
    expect(refused.body).toMatchObject({ code: 'PROMO_NOT_ELIGIBLE' });
    await place(repeat, '0300 7009999', 1_050_00).expect(201);

    await createPromo({
      code: 'BABYCARE',
      type: 'percentage',
      value: 20,
      includeCategoryIds: [babyCareCategory],
    });
    await createPromo({
      code: 'MINI20',
      type: 'percentage',
      value: 20,
      includeCategoryIds: [toysCategory],
    });
    const mixed = await cartWith(1);
    const wrong = await apply(mixed, 'BABYCARE').expect(422);
    expect(wrong.body.code).toBe('PROMO_NOT_ELIGIBLE');
    await apply(mixed, 'MINI20').expect(200);
    expect((await quote(mixed)).discountMinor).toBe(200_00);

    // Taking the code off leaves a plain quote.
    await store('delete', '/v1/store/cart/promo', mixed).expect(200);
    expect((await quote(mixed)).promo).toBeNull();
  });
});
