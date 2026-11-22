import type { NestExpressApplication } from '@nestjs/platform-express';
import type { AdminProduct, InventoryMovement } from '@mm/contracts';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { RATE_LIMITER } from '../../src/common/rate-limit/rate-limiter';
import type { MemoryRateLimiter } from '../../src/common/rate-limit/rate-limiter';
import { DATABASE, type Database } from '../../src/database/database.module';
import { runMigrations } from '../../src/database/migrate';
import { inventoryMovements, productVariants } from '../../src/database/schema';
import { seedReference } from '../../src/database/seeds/seed-reference';
import { adminWithToken } from '../helpers/admin-session';
import { createTempDatabase } from '../helpers/temp-database';
import { ADMIN_KEY, createTestApp } from '../helpers/test-app';

const available = inject('databaseAvailable');

describe.runIf(available)('inventory (PLAN §5.5, §8.3)', () => {
  let app: NestExpressApplication;
  let db: Database;
  let drop: () => Promise<void>;
  let originalUrl: string | undefined;
  let owner: string;
  let viewer: string;
  let agent: string;
  let categoryId: string;

  const api = (method: 'get' | 'post', path: string, token = owner) =>
    request(app.getHttpServer())
      [method](path)
      .set('x-mm-bff-key', ADMIN_KEY)
      .set('authorization', `Bearer ${token}`);

  async function product(title: string, sku: string, initialStock: number, lowStockThreshold = 3) {
    const created = await api('post', '/v1/admin/products')
      .send({
        title,
        primaryCategoryId: categoryId,
        variants: [{ sku, priceMinor: 999_00, initialStock, lowStockThreshold }],
      })
      .expect(201);
    return (created.body as AdminProduct).variants[0]!.id;
  }

  const adjust = (variantId: string, body: Record<string, unknown>, token = owner) =>
    api('post', `/v1/admin/inventory/${variantId}/adjustments`, token).send(body);

  beforeAll(async () => {
    const temp = await createTempDatabase();
    drop = temp.drop;
    await runMigrations(temp.url);
    originalUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = temp.url;
    app = await createTestApp();
    db = app.get(DATABASE);
    await seedReference(db);
    owner = (await adminWithToken(app, 'owner')).token;
    viewer = (await adminWithToken(app, 'viewer')).token;
    agent = (await adminWithToken(app, 'order_agent')).token;
    const categories = (await api('get', '/v1/admin/categories').expect(200)).body.data as Array<{
      id: string;
      path: string;
    }>;
    categoryId = categories.find((c) => c.path === 'home-and-living')!.id;
  }, 90_000);

  afterAll(async () => {
    await app?.close();
    process.env.DATABASE_URL = originalUrl;
    await drop?.();
  });

  beforeEach(() => {
    (app.get(RATE_LIMITER) as MemoryRateLimiter).reset();
  });

  it('records restocks, losses and counts in the ledger with who did it', async () => {
    const variantId = await product('Storage basket', 'BASKET-1', 4);

    const restock = await adjust(variantId, {
      reason: 'manual_restock',
      delta: 10,
      note: 'HHC delivery 22 Nov',
    }).expect(201);
    expect(restock.body.item).toMatchObject({ sku: 'BASKET-1', stockOnHand: 14 });
    expect(restock.body.movement).toMatchObject({
      delta: 10,
      reason: 'manual_restock',
      stockAfter: 14,
      actor: { type: 'admin', name: 'owner tester' },
    });

    await adjust(variantId, { reason: 'damage', delta: -2, note: 'Broken in transit' }).expect(201);
    // A shelf count of 11 when the system expected 12.
    const count = await adjust(variantId, {
      reason: 'correction',
      delta: -1,
      expectedStock: 12,
      note: 'Monthly count',
    }).expect(201);
    expect(count.body.item.stockOnHand).toBe(11);

    const history = await api(
      'get',
      `/v1/admin/inventory/${variantId}/movements?limit=2`,
      viewer,
    ).expect(200);
    expect(
      history.body.data.map((m: InventoryMovement) => [m.reason, m.delta, m.stockAfter]),
    ).toEqual([
      ['correction', -1, 11],
      ['damage', -2, 12],
    ]);
    const older = await api(
      'get',
      `/v1/admin/inventory/${variantId}/movements?limit=2&cursor=${history.body.meta.nextCursor}`,
    ).expect(200);
    expect(older.body.data.map((m: InventoryMovement) => m.reason)).toEqual([
      'manual_restock',
      'initial_stock',
    ]);
    expect(older.body.meta.nextCursor).toBeNull();
  });

  it('never goes below zero and refuses counts made against stale stock', async () => {
    const variantId = await product('Lunch box', 'LUNCH-1', 2);
    const below = await adjust(variantId, { reason: 'damage', delta: -3, note: 'Lost' }).expect(
      409,
    );
    expect(below.body.detail).toMatch(/below zero \(2 on hand\)/);

    const stale = await adjust(variantId, {
      reason: 'correction',
      delta: 5,
      expectedStock: 7,
      note: 'Count',
    }).expect(409);
    expect(stale.body.code).toBe('STALE_VERSION');

    // Reason and direction must agree, and every change needs a note.
    await adjust(variantId, { reason: 'manual_restock', delta: -1, note: 'Oops' }).expect(400);
    await adjust(variantId, { reason: 'damage', delta: 1, note: 'Oops' }).expect(400);
    await adjust(variantId, { reason: 'manual_restock', delta: 1, note: '' }).expect(400);
    await adjust(variantId, { reason: 'order_placed', delta: -1, note: 'Fake order' }).expect(400);
  });

  it('keeps stock and the ledger consistent under concurrent changes', async () => {
    const variantId = await product('Glass jar', 'JAR-CONC', 5);
    const attempts = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        adjust(variantId, { reason: 'damage', delta: -1, note: `Breakage ${i}` }),
      ),
    );
    expect(attempts.filter((r) => r.status === 201)).toHaveLength(5);
    expect(attempts.filter((r) => r.status === 409)).toHaveLength(5);

    const [variant] = await db
      .select({ stock: productVariants.stockOnHand })
      .from(productVariants)
      .where(eq(productVariants.id, variantId));
    const [{ total }] = (await db
      .select({ total: sql<number>`sum(${inventoryMovements.delta})::int` })
      .from(inventoryMovements)
      .where(eq(inventoryMovements.variantId, variantId))) as [{ total: number }];
    expect(variant?.stock).toBe(0);
    expect(total).toBe(0);
  });

  it('lists stock lowest first with low and out-of-stock filters', async () => {
    await product('Tea towel set', 'TOWEL-LOW', 2, 3);
    await product('Tea cosy', 'COSY-OUT', 0);
    await product('Tea tray', 'TRAY-OK', 40);

    const all = await api('get', '/v1/admin/inventory?q=tea', agent).expect(200);
    expect(all.body.data.map((i: { sku: string }) => i.sku)).toEqual([
      'COSY-OUT',
      'TOWEL-LOW',
      'TRAY-OK',
    ]);
    const low = await api('get', '/v1/admin/inventory?q=tea&stock=low').expect(200);
    expect(low.body.data.map((i: { sku: string }) => i.sku)).toEqual(['COSY-OUT', 'TOWEL-LOW']);
    const out = await api('get', '/v1/admin/inventory?q=tea&stock=out').expect(200);
    expect(out.body.data.map((i: { sku: string }) => i.sku)).toEqual(['COSY-OUT']);
    const bySku = await api('get', '/v1/admin/inventory?q=tray-&sort=-stock').expect(200);
    expect(bySku.body.data[0]).toMatchObject({
      sku: 'TRAY-OK',
      stockOnHand: 40,
      productStatus: 'draft',
    });
    expect(bySku.body.meta.total).toBe(1);
  });

  it('exports every variant as safe CSV', async () => {
    await product('=HYPERLINK("http://evil.example")', 'CSV-1', 1);
    const csv = await api('get', '/v1/admin/inventory/export', viewer).expect(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text).toContain('SKU,Product,Variant,Status,On hand');
    expect(csv.text).toContain(
      `CSV-1,"'=HYPERLINK(""http://evil.example"")",Default,Draft,1,3,Yes,`,
    );
  });

  it('lets viewers and order agents read stock but not change it', async () => {
    const variantId = await product('Doormat', 'MAT-1', 1);
    await adjust(variantId, { reason: 'manual_restock', delta: 1, note: 'Nope' }, viewer).expect(
      403,
    );
    await adjust(variantId, { reason: 'manual_restock', delta: 1, note: 'Nope' }, agent).expect(
      403,
    );
    await api('get', `/v1/admin/inventory/${variantId}/movements`, agent).expect(200);
  });
});
