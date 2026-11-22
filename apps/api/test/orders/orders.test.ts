import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type {
  AdminOrder,
  AdminOrderList,
  AdminProduct,
  AdminShipping,
  CheckoutQuote,
  PlacedOrder,
  StoreCartWithToken,
} from '@mm/contracts';
import { count, eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { RATE_LIMITER, type MemoryRateLimiter } from '../../src/common/rate-limit/rate-limiter';
import { DATABASE, type Database } from '../../src/database/database.module';
import { runMigrations } from '../../src/database/migrate';
import {
  emailMessages,
  jobs,
  orders,
  productVariants,
  storeSettings,
} from '../../src/database/schema';
import { DEFAULT_SETTINGS } from '../../src/database/seeds/reference-data';
import { seedReference } from '../../src/database/seeds/seed-reference';
import { EMAIL_SENDER, type MemoryEmailSender } from '../../src/modules/email/email.module';
import { JobRunner } from '../../src/modules/jobs/job-runner';
import { adminWithToken } from '../helpers/admin-session';
import { createTempDatabase } from '../helpers/temp-database';
import { ADMIN_KEY, STOREFRONT_KEY, createTestApp } from '../helpers/test-app';

const available = inject('databaseAvailable');

describe.runIf(available)('admin orders (PLAN §3.5, §6.4)', () => {
  let app: NestExpressApplication;
  let db: Database;
  let drop: () => Promise<void>;
  let originalUrl: string | undefined;
  let emails: MemoryEmailSender;
  const tokens: Record<'owner' | 'store_manager' | 'order_agent' | 'viewer', string> = {
    owner: '',
    store_manager: '',
    order_agent: '',
    viewer: '',
  };
  let blocks: AdminProduct;
  let lahore: string;
  let karachi: string;
  let phoneCounter = 0;

  const as = (role: keyof typeof tokens, method: 'get' | 'post' | 'patch' | 'put', path: string) =>
    request(app.getHttpServer())
      [method](path)
      .set('x-mm-bff-key', ADMIN_KEY)
      .set('authorization', `Bearer ${tokens[role]}`);
  const store = (method: 'get' | 'post', path: string, token?: string) => {
    const call = request(app.getHttpServer())
      [method](path)
      .set('x-mm-bff-key', STOREFRONT_KEY)
      .set('x-mm-client-ip', `203.0.113.${(phoneCounter % 200) + 20}`);
    return token ? call.set('x-mm-cart-token', token) : call;
  };
  const stock = async (variantId: string) =>
    (
      await db
        .select({ stock: productVariants.stockOnHand })
        .from(productVariants)
        .where(eq(productVariants.id, variantId))
    )[0]!.stock;
  /** Runs queued jobs, waiting for any already started right after a response to finish. */
  async function flushJobs(): Promise<void> {
    for (let round = 0; round < 20; round += 1) {
      await app.get(JobRunner).runDue({ budgetMs: 5_000 });
      const [pending] = await db
        .select({ total: count() })
        .from(jobs)
        .where(inArray(jobs.status, ['queued', 'running']));
      if (!pending?.total) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }

  /** A fresh guest order (own phone number, so open-order limits never interfere). */
  async function placeOrder(quantity = 2, name = 'Ayesha Khan'): Promise<string> {
    phoneCounter += 1;
    const cart = (
      await store('post', '/v1/store/cart/items')
        .send({ variantId: blocks.variants[0]!.id, quantity })
        .expect(200)
    ).body as StoreCartWithToken;
    const quote = (
      await store('post', '/v1/store/checkout/quote', cart.token!)
        .send({ cityId: lahore })
        .expect(200)
    ).body as CheckoutQuote;
    const placed = (
      await store('post', '/v1/store/orders', cart.token!)
        .set('idempotency-key', randomUUID())
        .send({
          contact: {
            name,
            phone: `0300 ${String(1_000_000 + phoneCounter).slice(-7)}`,
            email: `buyer${phoneCounter}@example.test`,
          },
          address: { cityId: lahore, area: 'Gulberg III', line1: 'House 12, Street 4' },
          expectedTotalMinor: quote.totalMinor,
        })
        .expect(201)
    ).body as PlacedOrder;
    return placed.orderNumber;
  }
  const get = async (number: string, role: keyof typeof tokens = 'owner') =>
    (await as(role, 'get', `/v1/admin/orders/${number}`).expect(200)).body as AdminOrder;
  const move = (
    number: string,
    body: Record<string, unknown>,
    role: keyof typeof tokens = 'order_agent',
  ) => as(role, 'post', `/v1/admin/orders/${number}/status`).send(body);
  async function moveOk(number: string, to: string, extra: Record<string, unknown> = {}) {
    const current = await get(number);
    return (
      await move(number, { to, expectedVersion: current.version, ...extra }, 'owner').expect(200)
    ).body as AdminOrder;
  }

  beforeAll(async () => {
    const temp = await createTempDatabase();
    drop = temp.drop;
    await runMigrations(temp.url);
    originalUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = temp.url;
    app = await createTestApp();
    db = app.get<Database>(DATABASE);
    emails = app.get(EMAIL_SENDER);
    await seedReference(db);
    for (const role of Object.keys(tokens) as Array<keyof typeof tokens>) {
      tokens[role] = (await adminWithToken(app, role)).token;
    }

    const categories = (await as('owner', 'get', '/v1/admin/categories').expect(200)).body
      .data as Array<{ id: string; path: string }>;
    const toys = categories.find((c) => c.path === 'mini-world/toys-and-games')!.id;
    const created = (
      await as('owner', 'post', '/v1/admin/products')
        .send({
          title: 'Stacking blocks',
          primaryCategoryId: toys,
          variants: [{ sku: 'BLOCKS-1', priceMinor: 1_000_00, initialStock: 100 }],
        })
        .expect(201)
    ).body as AdminProduct;
    blocks = (
      await as('owner', 'post', `/v1/admin/products/${created.id}/publish`)
        .send({ expectedVersion: created.version })
        .expect(200)
    ).body as AdminProduct;

    const shipping = (await as('owner', 'get', '/v1/admin/shipping').expect(200))
      .body as AdminShipping;
    const major = shipping.zones.find((zone) => zone.name === 'Major cities')!;
    await as('owner', 'put', `/v1/admin/shipping/zones/${major.id}`)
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

  it('takes an order from placed to delivered, emailing the customer at each step', async () => {
    const number = await placeOrder();
    await flushJobs();
    const placedEmail = emails.sent.find((m) => m.subject === `We got your order ${number}`);
    expect(placedEmail?.text).toContain('/track?order=');

    let order = await get(number, 'order_agent');
    expect(order).toMatchObject({
      status: 'pending_confirmation',
      version: 1,
      nextStatuses: ['confirmed', 'cancelled'],
      addressEditable: true,
      totalMinor: 2_200_00,
      address: { city: 'Lahore', area: 'Gulberg III' },
    });

    const confirmed = await move(number, {
      to: 'confirmed',
      expectedVersion: 1,
      customerMessage: 'Thanks for confirming on WhatsApp!',
    }).expect(200);
    expect(confirmed.body).toMatchObject({ status: 'confirmed', version: 2 });

    // A second agent working from the old page is told to refresh, not silently overwritten.
    const stale = await move(number, { to: 'packed', expectedVersion: 1 }).expect(409);
    expect(stale.body.code).toBe('STALE_VERSION');

    // Skipping ahead is refused by the status table.
    const skip = await move(number, { to: 'delivered', expectedVersion: 2 }).expect(409);
    expect(skip.body.code).toBe('INVALID_STATUS_TRANSITION');

    await move(number, { to: 'packed', expectedVersion: 2 }).expect(200);
    const noTracking = await move(number, { to: 'shipped', expectedVersion: 3 }).expect(400);
    expect(noTracking.body.errors.map((e: { path: string }) => e.path)).toEqual(
      expect.arrayContaining(['courierName', 'trackingNumber']),
    );
    await move(number, {
      to: 'shipped',
      expectedVersion: 3,
      courierName: 'TCS',
      trackingNumber: '779912345',
    }).expect(200);
    order = (await move(number, { to: 'delivered', expectedVersion: 4 }).expect(200))
      .body as AdminOrder;
    expect(order).toMatchObject({
      status: 'delivered',
      paymentStatus: 'collected',
      courier: { name: 'TCS', trackingNumber: '779912345' },
      nextStatuses: ['return_requested'],
      addressEditable: false,
    });
    expect(order.returnWindowEndsAt).not.toBeNull();

    await flushJobs();
    const subjects = emails.sent.map((m) => m.subject);
    for (const subject of [
      `Order ${number} is confirmed`,
      `Order ${number} is packed`,
      `Order ${number} is on its way`,
      `Order ${number} is delivered`,
    ]) {
      expect(subjects).toContain(subject);
    }
    const shippedEmail = emails.sent.find((m) => m.subject === `Order ${number} is on its way`)!;
    expect(shippedEmail.text).toContain('779912345');
    const confirmedEmail = emails.sent.find((m) => m.subject === `Order ${number} is confirmed`)!;
    expect(confirmedEmail.text).toContain('Thanks for confirming on WhatsApp!');

    // The timeline shows every move, newest first, and each email that went out.
    order = await get(number);
    const moves = order.timeline.filter((e) => e.type === 'status_changed').map((e) => e.toStatus);
    expect(moves).toEqual(['delivered', 'shipped', 'packed', 'confirmed']);
    expect(order.timeline.filter((e) => e.type === 'email_sent')).toHaveLength(5);
    const records = await db
      .select()
      .from(emailMessages)
      .where(eq(emailMessages.entityId, order.id));
    expect(records.every((record) => record.status === 'sent')).toBe(true);
  });

  it('cancelling puts the stock back; only managers can cancel a packed order', async () => {
    const variant = blocks.variants[0]!.id;
    const before = await stock(variant);
    const number = await placeOrder(3);
    expect(await stock(variant)).toBe(before - 3);

    const noReason = await move(number, { to: 'cancelled', expectedVersion: 1 }).expect(400);
    expect(noReason.body.errors[0].path).toBe('note');
    await move(number, { to: 'confirmed', expectedVersion: 1 }).expect(200);
    await move(number, { to: 'packed', expectedVersion: 2 }).expect(200);

    const agent = await get(number, 'order_agent');
    expect(agent.nextStatuses).toEqual(['shipped']);
    await move(number, {
      to: 'cancelled',
      expectedVersion: 3,
      note: 'Customer changed their mind',
    }).expect(403);

    await move(
      number,
      { to: 'cancelled', expectedVersion: 3, note: 'Customer changed their mind' },
      'store_manager',
    ).expect(200);
    expect(await stock(variant)).toBe(before);
    const order = await get(number);
    expect(order.status).toBe('cancelled');
    expect(order.nextStatuses).toEqual([]);
  });

  it('records returns item by item and the refund that follows', async () => {
    const variant = blocks.variants[0]!.id;
    const number = await placeOrder(2);
    await moveOk(number, 'confirmed');
    await moveOk(number, 'packed');
    await moveOk(number, 'shipped', { courierName: 'Leopards', trackingNumber: 'LP-55' });
    await moveOk(number, 'delivered');
    await moveOk(number, 'return_requested', { note: 'Wrong colour' });

    const before = await stock(variant);
    const order = await get(number);
    const missing = await move(
      number,
      { to: 'returned', expectedVersion: order.version },
      'owner',
    ).expect(400);
    expect(missing.body.errors[0].path).toBe('items');

    const returned = await moveOk(number, 'returned', {
      items: [{ orderItemId: order.items[0]!.id, decision: 'restock' }],
    });
    expect(returned.items[0]!.restockDecision).toBe('restock');
    expect(await stock(variant)).toBe(before + 2);

    const tooMuch = await move(
      number,
      {
        to: 'refunded',
        expectedVersion: returned.version,
        refund: { method: 'easypaisa', reference: 'EP-1234', amountMinor: 9_999_00 },
      },
      'owner',
    ).expect(400);
    expect(tooMuch.body.errors[0].path).toBe('refund.amountMinor');

    const refunded = await moveOk(number, 'refunded', {
      refund: { method: 'easypaisa', reference: 'EP-1234', amountMinor: 2_000_00 },
    });
    expect(refunded).toMatchObject({ status: 'refunded', paymentStatus: 'partially_refunded' });
    const event = refunded.timeline.find((e) => e.toStatus === 'refunded')!;
    expect(event.metadata.refund).toMatchObject({ reference: 'EP-1234', methodLabel: 'Easypaisa' });
  });

  it('lists queues oldest first with counts, and finds orders by phone however typed', async () => {
    const first = await placeOrder(1, 'Queue First');
    const second = await placeOrder(1, 'Queue Second');
    const list = (
      await as('viewer', 'get', '/v1/admin/orders?view=needs_confirmation&pageSize=100').expect(200)
    ).body as AdminOrderList;
    const numbers = list.data.map((row) => row.orderNumber);
    expect(numbers.indexOf(first)).toBeLessThan(numbers.indexOf(second));
    expect(list.counts.needs_confirmation).toBe(list.meta.total);
    expect(list.data[0]).toMatchObject({
      status: 'pending_confirmation',
      city: 'Lahore',
      itemCount: 1,
    });

    const target = await get(second);
    const local = `0${target.customer.phoneE164.slice(3)}`;
    for (const q of [local, target.customer.phoneE164, second.toLowerCase(), 'queue second']) {
      const found = (
        await as('viewer', 'get', `/v1/admin/orders?q=${encodeURIComponent(q)}`).expect(200)
      ).body as AdminOrderList;
      expect(found.data.map((row) => row.orderNumber)).toEqual([second]);
    }

    // Viewers can look but not change anything; exports need their own permission.
    await move(second, { to: 'confirmed', expectedVersion: 1 }, 'viewer').expect(403);
    await as('viewer', 'get', '/v1/admin/orders/export').expect(403);
    const csv = await as('owner', 'get', '/v1/admin/orders/export?view=needs_confirmation').expect(
      200,
    );
    expect(csv.text).toContain(second);
    expect(csv.text).toContain('COD amount (Rs)');
  });

  it('flags orders past the confirmation target', async () => {
    const number = await placeOrder(1);
    await db
      .insert(storeSettings)
      .values({
        key: 'checkout.cod',
        value: { ...(DEFAULT_SETTINGS['checkout.cod'] as object), confirmationSlaHours: 1 },
      })
      .onConflictDoUpdate({
        target: storeSettings.key,
        set: {
          value: { ...(DEFAULT_SETTINGS['checkout.cod'] as object), confirmationSlaHours: 1 },
        },
      });
    await db
      .update(orders)
      .set({ placedAt: new Date(Date.now() - 2 * 3_600_000) })
      .where(eq(orders.orderNumber, number));
    const list = (await as('owner', 'get', `/v1/admin/orders?q=${number}`).expect(200))
      .body as AdminOrderList;
    expect(list.data[0]!.overdue).toBe(true);
    expect(list.overdueCount).toBeGreaterThanOrEqual(1);
  });

  it('fixes the address before shipping, adds notes, and lets the owner correct mistakes', async () => {
    const number = await placeOrder(1);
    const order = await get(number);
    const updated = (
      await as('order_agent', 'patch', `/v1/admin/orders/${number}/address`)
        .send({
          expectedVersion: order.version,
          fullName: 'Ayesha K.',
          phone: '0301 2223334',
          cityId: karachi,
          area: 'DHA Phase 6',
          line1: 'House 5, Street 9',
          note: 'Customer moved to Karachi for the week',
        })
        .expect(200)
    ).body as AdminOrder;
    expect(updated.address).toMatchObject({ city: 'Karachi', area: 'DHA Phase 6' });
    expect(updated.customer.phoneE164).toBe('+923012223334');
    expect(updated.timeline[0]).toMatchObject({ type: 'address_changed' });

    const noted = (
      await as('viewer', 'post', `/v1/admin/orders/${number}/notes`)
        .send({ note: 'Prefers a call after 6 pm' })
        .expect(200)
    ).body as AdminOrder;
    expect(noted.timeline[0]).toMatchObject({
      type: 'note_added',
      internalNote: 'Prefers a call after 6 pm',
    });

    await as('store_manager', 'post', `/v1/admin/orders/${number}/correction`)
      .send({ to: 'delivered', expectedVersion: noted.version, note: 'Testing a correction' })
      .expect(403);
    const corrected = (
      await as('owner', 'post', `/v1/admin/orders/${number}/correction`)
        .send({
          to: 'confirmed',
          expectedVersion: noted.version,
          note: 'Confirmed by phone earlier',
        })
        .expect(200)
    ).body as AdminOrder;
    expect(corrected.status).toBe('confirmed');
    expect(corrected.timeline[0]).toMatchObject({
      type: 'correction',
      fromStatus: 'pending_confirmation',
    });
  });

  it('respects the per-status email switches in Settings', async () => {
    await db
      .insert(storeSettings)
      .values({
        key: 'notifications.orderEmails',
        value: { ...(DEFAULT_SETTINGS['notifications.orderEmails'] as object), confirmed: false },
      })
      .onConflictDoUpdate({
        target: storeSettings.key,
        set: {
          value: { ...(DEFAULT_SETTINGS['notifications.orderEmails'] as object), confirmed: false },
        },
      });
    const number = await placeOrder(1);
    await move(number, { to: 'confirmed', expectedVersion: 1 }).expect(200);
    await flushJobs();
    expect(emails.sent.some((m) => m.subject === `Order ${number} is confirmed`)).toBe(false);
    expect(emails.sent.some((m) => m.subject === `We got your order ${number}`)).toBe(true);
  });
});
