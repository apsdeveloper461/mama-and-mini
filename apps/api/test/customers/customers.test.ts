import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type {
  AdminCustomer,
  AdminCustomerList,
  AdminDashboard,
  AdminOrder,
  AdminProduct,
  AdminShipping,
  CheckoutQuote,
  CustomerSessionResponse,
  PlacedOrder,
  StoreCartWithToken,
} from '@mm/contracts';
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

describe.runIf(available)('admin customers and overview (PLAN §5.5)', () => {
  let app: NestExpressApplication;
  let drop: () => Promise<void>;
  let originalUrl: string | undefined;
  const tokens = { owner: '', store_manager: '', order_agent: '', viewer: '', catalog_manager: '' };
  type Role = keyof typeof tokens;
  let variantId: string;
  let lahore: string;
  let ipCounter = 30;

  const as = (role: Role, method: 'get' | 'post' | 'put', path: string) =>
    request(app.getHttpServer())
      [method](path)
      .set('x-mm-bff-key', ADMIN_KEY)
      .set('authorization', `Bearer ${tokens[role]}`);
  const store = (method: 'get' | 'post', path: string, headers: Record<string, string> = {}) => {
    const call = request(app.getHttpServer())
      [method](path)
      .set('x-mm-bff-key', STOREFRONT_KEY)
      .set('x-mm-client-ip', `203.0.113.${ipCounter}`);
    for (const [key, value] of Object.entries(headers)) call.set(key, value);
    return call;
  };

  async function register(name: string, email: string, phone: string) {
    ipCounter += 1;
    return (
      await store('post', '/v1/store/auth/register')
        .send({ name, email, phone, password: 'a long enough password' })
        .expect(201)
    ).body as CustomerSessionResponse;
  }

  /** Places an order as a guest (no access token) or as a signed-in customer. */
  async function placeOrder(phone: string, accessToken?: string) {
    ipCounter += 1;
    const auth: Record<string, string> = accessToken
      ? { authorization: `Bearer ${accessToken}` }
      : {};
    const base = accessToken ? '/v1/me' : '/v1/store';
    const cartPath = accessToken ? '/v1/me/cart/items' : '/v1/store/cart/items';
    const cart = (await store('post', cartPath, auth).send({ variantId, quantity: 1 }).expect(200))
      .body as StoreCartWithToken;
    const cartHeader: Record<string, string> = accessToken
      ? {}
      : { 'x-mm-cart-token': cart.token! };
    const quote = (
      await store('post', `${base}/checkout/quote`, { ...auth, ...cartHeader })
        .send({ cityId: lahore })
        .expect(200)
    ).body as CheckoutQuote;
    return await store('post', `${base}/orders`, {
      ...auth,
      ...cartHeader,
      'idempotency-key': randomUUID(),
    }).send({
      contact: { name: 'Shopper Test', phone, email: `shopper${ipCounter}@example.test` },
      address: { cityId: lahore, area: 'Johar Town', line1: 'House 1, Street 2' },
      expectedTotalMinor: quote.totalMinor,
    });
  }

  beforeAll(async () => {
    const temp = await createTempDatabase();
    drop = temp.drop;
    await runMigrations(temp.url);
    originalUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = temp.url;
    app = await createTestApp();
    await seedReference(app.get<Database>(DATABASE));
    for (const role of Object.keys(tokens) as Role[]) {
      tokens[role] = (await adminWithToken(app, role)).token;
    }

    const categories = (await as('owner', 'get', '/v1/admin/categories').expect(200)).body
      .data as Array<{ id: string; path: string }>;
    const created = (
      await as('owner', 'post', '/v1/admin/products')
        .send({
          title: 'Soft bunny',
          primaryCategoryId: categories.find((c) => c.path === 'mini-world/toys-and-games')!.id,
          variants: [{ sku: 'BUNNY-1', priceMinor: 900_00, initialStock: 6, lowStockThreshold: 5 }],
        })
        .expect(201)
    ).body as AdminProduct;
    const product = (
      await as('owner', 'post', `/v1/admin/products/${created.id}/publish`)
        .send({ expectedVersion: created.version })
        .expect(200)
    ).body as AdminProduct;
    variantId = product.variants[0]!.id;

    const shipping = (await as('owner', 'get', '/v1/admin/shipping').expect(200))
      .body as AdminShipping;
    const major = shipping.zones.find((zone) => zone.name === 'Major cities')!;
    await as('owner', 'put', `/v1/admin/shipping/zones/${major.id}`)
      .send({
        name: major.name,
        description: major.description,
        rate: {
          feeMinor: 150_00,
          freeOverMinor: null,
          etaMinDays: 2,
          etaMaxDays: 3,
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

  it('lists customers with order totals, masking contacts for staff without PII access', async () => {
    const session = await register('Mehwish Raza', 'mehwish@example.test', '0312 4445556');
    // One order with the account, one placed earlier as a guest with the same phone.
    expect((await placeOrder('0312 4445556')).status).toBe(201);
    expect((await placeOrder('0312 4445556', session.tokens.accessToken)).status).toBe(201);

    const list = (await as('order_agent', 'get', '/v1/admin/customers?q=0312%20444').expect(200))
      .body as AdminCustomerList;
    expect(list.data).toHaveLength(1);
    expect(list.data[0]).toMatchObject({
      name: 'Mehwish Raza',
      email: 'mehwish@example.test',
      phone: '0312 4445556',
      orderCount: 2,
      spentMinor: 0,
      status: 'active',
      codBlocked: false,
    });
    expect(list.data[0]!.lastOrderAt).toMatch(/Z$/);

    const masked = (await as('viewer', 'get', '/v1/admin/customers?q=mehwish').expect(200))
      .body as AdminCustomerList;
    expect(masked.data[0]).toMatchObject({ email: 'm••••@example.test', phone: '0312 ***5556' });

    const detail = (
      await as('viewer', 'get', `/v1/admin/customers/${list.data[0]!.id}`).expect(200)
    ).body as AdminCustomer;
    expect(detail.contactsVisible).toBe(false);
    expect(detail.orders.map((o) => o.asGuest).sort()).toEqual([false, true]);
    expect(detail.activeSessions).toBe(1);

    // Catalog managers have no customer access at all.
    await as('catalog_manager', 'get', '/v1/admin/customers').expect(403);
  });

  it('turns an account off (signing it out) and blocks cash on delivery', async () => {
    const session = await register('Nida Shah', 'nida@example.test', '0322 1112223');
    const id = session.customer.id;

    // Order agents can read and add notes, but not change the account.
    await as('order_agent', 'post', `/v1/admin/customers/${id}/notes`)
      .send({ note: 'Prefers WhatsApp' })
      .expect(200);
    await as('order_agent', 'post', `/v1/admin/customers/${id}/cod-block`)
      .send({ blocked: true, reason: 'Refused 3 parcels' })
      .expect(403);

    const missingReason = await as('store_manager', 'post', `/v1/admin/customers/${id}/cod-block`)
      .send({ blocked: true })
      .expect(400);
    expect(missingReason.body.errors[0].path).toBe('reason');
    const blocked = (
      await as('store_manager', 'post', `/v1/admin/customers/${id}/cod-block`)
        .send({ blocked: true, reason: 'Refused 3 parcels' })
        .expect(200)
    ).body as AdminCustomer;
    expect(blocked).toMatchObject({ codBlocked: true, codBlockReason: 'Refused 3 parcels' });
    expect(blocked.notes.map((n) => n.note)).toEqual([
      'Cash on delivery blocked: Refused 3 parcels',
      'Prefers WhatsApp',
    ]);
    const refused = await placeOrder('0322 1112223', session.tokens.accessToken);
    expect(refused.status).toBe(403);
    expect(refused.body.code).toBe('COD_BLOCKED');

    const disabled = (
      await as('store_manager', 'post', `/v1/admin/customers/${id}/status`)
        .send({ status: 'disabled', reason: 'Fake orders' })
        .expect(200)
    ).body as AdminCustomer;
    expect(disabled).toMatchObject({ status: 'disabled', activeSessions: 0 });
    await store('get', '/v1/me', { authorization: `Bearer ${session.tokens.accessToken}` }).expect(
      401,
    );

    const filtered = (
      await as('owner', 'get', '/v1/admin/customers?status=disabled&codBlocked=true').expect(200)
    ).body as AdminCustomerList;
    expect(filtered.data.map((c) => c.id)).toEqual([id]);
  });

  it('signs a customer out everywhere', async () => {
    const session = await register('Rabia Noor', 'rabia@example.test', '0333 9998887');
    const after = (
      await as('store_manager', 'post', `/v1/admin/customers/${session.customer.id}/sign-out`)
        .send({})
        .expect(200)
    ).body as AdminCustomer;
    expect(after.activeSessions).toBe(0);
    expect(after.status).toBe('active');
  });

  it('blocks a guest number from the order page', async () => {
    const response = await placeOrder('0345 6667778');
    expect(response.status).toBe(201);
    const placed = response.body as PlacedOrder;
    const blocked = (
      await as('store_manager', 'post', `/v1/admin/orders/${placed.orderNumber}/cod-block`)
        .send({ blocked: true, reason: 'Fake address twice' })
        .expect(200)
    ).body as AdminOrder;
    expect(blocked.customer.codBlocked).toBe(true);
    const again = await placeOrder('0345 6667778');
    expect(again.body.code).toBe('COD_BLOCKED');

    const allowed = (
      await as('store_manager', 'post', `/v1/admin/orders/${placed.orderNumber}/cod-block`)
        .send({ blocked: false })
        .expect(200)
    ).body as AdminOrder;
    expect(allowed.customer.codBlocked).toBe(false);
    expect(allowed.timeline[0]!.internalNote).toContain('allowed again');
  });

  it('shows today, the week, the queues and stock alerts on the Overview', async () => {
    const dashboard = (await as('catalog_manager', 'get', '/v1/admin/dashboard').expect(200))
      .body as AdminDashboard;
    expect(dashboard.week).toHaveLength(7);
    expect(dashboard.today.orders).toBe(3);
    expect(dashboard.week.at(-1)!.orders).toBe(dashboard.today.orders);
    expect(dashboard.today.bookedMinor).toBe(dashboard.today.orders * 1_050_00);
    expect(dashboard.queues.needsConfirmation).toBe(dashboard.today.orders);
    // 6 bunnies, 3 sold, alert at 5: one low-stock variant.
    expect(dashboard.stock).toEqual({ low: 1, out: 0 });
    expect(dashboard.setup).toMatchObject({
      hasProducts: true,
      hasDeliveryRates: true,
      hasTeam: true,
      trustClaimsConfirmed: false,
    });
  });

  it('lets owners switch order emails per status', async () => {
    const current = (await as('owner', 'get', '/v1/admin/settings/order-emails').expect(200))
      .body as Record<string, boolean>;
    expect(current.shipped).toBe(true);
    const saved = (
      await as('owner', 'put', '/v1/admin/settings/order-emails')
        .send({ ...current, packed: false })
        .expect(200)
    ).body as Record<string, boolean>;
    expect(saved.packed).toBe(false);
    await as('store_manager', 'get', '/v1/admin/settings/order-emails').expect(403);
  });
});
