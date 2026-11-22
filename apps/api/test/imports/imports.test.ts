import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { ImageUploadTarget, ImportJob, InventoryMovement } from '@mm/contracts';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { RATE_LIMITER } from '../../src/common/rate-limit/rate-limiter';
import type { MemoryRateLimiter } from '../../src/common/rate-limit/rate-limiter';
import { DATABASE, type Database } from '../../src/database/database.module';
import { runMigrations } from '../../src/database/migrate';
import { inventoryMovements, products, productVariants } from '../../src/database/schema';
import { seedReference } from '../../src/database/seeds/seed-reference';
import { adminWithToken } from '../helpers/admin-session';
import { createTempDatabase } from '../helpers/temp-database';
import { ADMIN_KEY, createTestApp } from '../helpers/test-app';

const available = inject('databaseAvailable');

const HHC_FILE = [
  'Item Code,Product Name,Section,MRP,Offer Price,Qty,Details',
  'HHC 101,Wooden Stacking Rings,Kids Accessories,"1,250",999,8,Smooth beech wood rings.',
  'HHC/102,Steel Lunch Box,Home & Living,Rs 1850,,15,',
  'HHC 103,Mystery Item,Garden Tools,450,,3,',
  'HHC 104,Bad Price Bottle,Kids Accessories,ask,,2,',
  'EXIST-1,Existing Cushion,Home & Living,2200,1800,4,',
].join('\n');

describe.runIf(available)('supplier CSV import (PLAN §5.5)', () => {
  let app: NestExpressApplication;
  let db: Database;
  let drop: () => Promise<void>;
  let storageDir: string;
  let originalUrl: string | undefined;
  let owner: string;
  let manager: string;
  let agent: string;

  const api = (method: 'get' | 'post' | 'put', path: string, token = owner) =>
    request(app.getHttpServer())
      [method](path)
      .set('x-mm-bff-key', ADMIN_KEY)
      .set('authorization', `Bearer ${token}`);
  const local = (url: string) => {
    const parsed = new URL(url);
    return `${parsed.pathname}${parsed.search}`;
  };

  async function uploadCsv(text: string, fileName = 'hhc-export.csv'): Promise<ImportJob> {
    const target = (await api('post', '/v1/admin/imports/uploads').expect(200))
      .body as ImageUploadTarget;
    await request(app.getHttpServer())
      .put(local(target.uploadUrl))
      .set('content-type', 'text/csv')
      .send(Buffer.from(text))
      .expect(204);
    return (
      await api('post', '/v1/admin/imports')
        .send({ uploadToken: target.uploadToken, fileName })
        .expect(201)
    ).body as ImportJob;
  }

  async function waitForCompletion(id: string): Promise<ImportJob> {
    let job: ImportJob | undefined;
    await vi.waitFor(
      async () => {
        job = (await api('get', `/v1/admin/imports/${id}`).expect(200)).body as ImportJob;
        expect(job.status).toBe('completed');
      },
      { timeout: 15_000, interval: 200 },
    );
    return job!;
  }

  beforeAll(async () => {
    const temp = await createTempDatabase();
    drop = temp.drop;
    await runMigrations(temp.url);
    originalUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = temp.url;
    storageDir = await mkdtemp(join(tmpdir(), 'mm-imports-'));
    process.env.LOCAL_STORAGE_DIR = storageDir;
    app = await createTestApp();
    db = app.get(DATABASE);
    await seedReference(db);
    owner = (await adminWithToken(app, 'owner')).token;
    manager = (await adminWithToken(app, 'catalog_manager')).token;
    agent = (await adminWithToken(app, 'order_agent')).token;

    const categories = (await api('get', '/v1/admin/categories').expect(200)).body.data as Array<{
      id: string;
      path: string;
    }>;
    await api('post', '/v1/admin/products')
      .send({
        title: 'Existing cushion',
        primaryCategoryId: categories.find((c) => c.path === 'home-and-living')!.id,
        description: 'Written by staff; an import must not overwrite it.',
        variants: [{ sku: 'EXIST-1', priceMinor: 2_500_00, initialStock: 10 }],
      })
      .expect(201);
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

  it('reads the file, guesses the columns and lists supplier categories with saved mappings', async () => {
    const job = await uploadCsv(HHC_FILE);
    expect(job).toMatchObject({
      status: 'uploaded',
      headers: ['Item Code', 'Product Name', 'Section', 'MRP', 'Offer Price', 'Qty', 'Details'],
      columns: {
        sku: 'Item Code',
        title: 'Product Name',
        category: 'Section',
        price: 'MRP',
        salePrice: 'Offer Price',
        stock: 'Qty',
        description: 'Details',
      },
      totals: { rows: 5 },
    });
    expect(job.sampleRows[0]).toMatchObject({ 'Item Code': 'HHC 101', MRP: '1,250' });
    const sections = Object.fromEntries(job.sourceCategories.map((c) => [c.name, c.categoryId]));
    // The Brand Guide's HHC sections come pre-mapped; unknown ones wait for a choice.
    expect(sections['Kids Accessories']).not.toBeNull();
    expect(sections['Home & Living']).not.toBeNull();
    expect(sections['Garden Tools']).toBeNull();
  });

  it('checks every row without writing products, then imports drafts and updates by SKU', async () => {
    const job = await uploadCsv(HHC_FILE);
    const checked = (await api('post', `/v1/admin/imports/${job.id}/validate`).expect(200))
      .body as ImportJob;
    expect(checked.status).toBe('validated');
    expect(checked.totals).toMatchObject({ create: 2, update: 1, error: 2 });
    const errors = (await api('get', `/v1/admin/imports/${job.id}/rows?outcome=error`).expect(200))
      .body;
    expect(
      errors.data.map((r: { rowNumber: number; messages: string[] }) => [r.rowNumber, r.messages]),
    ).toEqual([
      [4, ['Choose a store category for "Garden Tools"']],
      [5, ['Price "ask" is not an amount']],
    ]);
    expect(await db.select().from(products).where(eq(products.title, 'Steel Lunch Box'))).toEqual(
      [],
    );

    // Map the unknown section, check again, then import.
    const categories = (await api('get', '/v1/admin/categories').expect(200)).body.data as Array<{
      id: string;
      path: string;
    }>;
    await api('put', '/v1/admin/imports/category-mappings')
      .send({
        mappings: [
          {
            sourceCategory: 'Garden Tools',
            categoryId: categories.find((c) => c.path === 'home-and-living')!.id,
          },
        ],
      })
      .expect(204);
    const rechecked = (await api('post', `/v1/admin/imports/${job.id}/validate`).expect(200))
      .body as ImportJob;
    expect(rechecked.totals).toMatchObject({ create: 3, update: 1, error: 1 });

    const errorsCsv = await api('get', `/v1/admin/imports/${job.id}/errors`).expect(200);
    expect(errorsCsv.text).toContain('Row,Problems,Item Code,Product Name');
    expect(errorsCsv.text).toContain('5,"Price ""ask"" is not an amount",HHC 104,Bad Price Bottle');

    await api('post', `/v1/admin/imports/${job.id}/commit`, manager).expect(202);
    const done = await waitForCompletion(job.id);
    expect(done).toMatchObject({ createdCount: 3, updatedCount: 1, totals: { processed: 4 } });

    const [created] = await db
      .select({ product: products, variant: productVariants })
      .from(productVariants)
      .innerJoin(products, eq(products.id, productVariants.productId))
      .where(eq(productVariants.sku, 'HHC-102'));
    expect(created?.product).toMatchObject({ title: 'Steel Lunch Box', status: 'draft' });
    expect(created?.variant).toMatchObject({ priceMinor: 1_850_00, stockOnHand: 15 });
    const [opening] = await db
      .select()
      .from(inventoryMovements)
      .where(eq(inventoryMovements.variantId, created!.variant.id));
    expect(opening).toMatchObject({
      reason: 'import',
      referenceType: 'import_job',
      referenceId: job.id,
    });

    // The existing product keeps its name and description; price, sale price and stock follow the file.
    const [updated] = await db
      .select({ product: products, variant: productVariants })
      .from(productVariants)
      .innerJoin(products, eq(products.id, productVariants.productId))
      .where(eq(productVariants.sku, 'EXIST-1'));
    expect(updated?.product.title).toBe('Existing cushion');
    expect(updated?.product.descriptionText).toBe(
      'Written by staff; an import must not overwrite it.',
    );
    expect(updated?.variant).toMatchObject({
      priceMinor: 2_200_00,
      salePriceMinor: 1_800_00,
      stockOnHand: 4,
    });
    const history = (
      await api('get', `/v1/admin/inventory/${updated!.variant.id}/movements`).expect(200)
    ).body.data as InventoryMovement[];
    expect(history[0]).toMatchObject({ reason: 'import', delta: -6, stockAfter: 4 });

    // A finished import can't be re-checked or re-run.
    await api('post', `/v1/admin/imports/${job.id}/validate`).expect(409);
    await api('post', `/v1/admin/imports/${job.id}/commit`).expect(409);
  });

  it('requires the key columns and only columns that exist', async () => {
    const job = await uploadCsv(HHC_FILE);
    const missing = await api('put', `/v1/admin/imports/${job.id}/columns`)
      .send({ columns: { sku: 'Item Code', title: 'Product Name' } })
      .expect(400);
    expect(missing.body.errors.map((e: { path: string }) => e.path)).toEqual([
      'columns.category',
      'columns.price',
    ]);
    await api('put', `/v1/admin/imports/${job.id}/columns`)
      .send({ columns: { sku: 'Nope', title: 'Product Name', category: 'Section', price: 'MRP' } })
      .expect(400);
    const changed = await api('put', `/v1/admin/imports/${job.id}/columns`)
      .send({
        columns: {
          sku: 'Item Code',
          title: 'Product Name',
          category: 'Section',
          price: 'Offer Price',
        },
      })
      .expect(200);
    expect(changed.body.columns.price).toBe('Offer Price');
    await api('post', `/v1/admin/imports/${job.id}/commit`).expect(409);
  });

  it('explains files it cannot read', async () => {
    const target = (await api('post', '/v1/admin/imports/uploads').expect(200))
      .body as ImageUploadTarget;
    await request(app.getHttpServer())
      .put(local(target.uploadUrl))
      .set('content-type', 'text/csv')
      .send(Buffer.from('Item Code,Name\n'))
      .expect(204);
    const rejected = await api('post', '/v1/admin/imports')
      .send({ uploadToken: target.uploadToken, fileName: 'empty.csv' })
      .expect(400);
    expect(rejected.body.errors[0]).toMatchObject({ path: 'file', code: 'invalid_file' });
  });

  it('is limited to people who can import products', async () => {
    await api('post', '/v1/admin/imports/uploads', agent).expect(403);
    await api('get', '/v1/admin/imports', agent).expect(403);
    const list = await api('get', '/v1/admin/imports', manager).expect(200);
    expect(list.body.data.length).toBeGreaterThan(0);
  });
});
