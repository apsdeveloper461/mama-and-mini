import type { NestExpressApplication } from '@nestjs/platform-express';
import type { AdminCategory, AdminProduct } from '@mm/contracts';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { RATE_LIMITER } from '../../src/common/rate-limit/rate-limiter';
import type { MemoryRateLimiter } from '../../src/common/rate-limit/rate-limiter';
import { DATABASE, type Database } from '../../src/database/database.module';
import { runMigrations } from '../../src/database/migrate';
import {
  auditLogs,
  inventoryMovements,
  products,
  productVariants,
  slugRedirects,
} from '../../src/database/schema';
import { seedReference } from '../../src/database/seeds/seed-reference';
import { adminWithToken } from '../helpers/admin-session';
import { createTempDatabase } from '../helpers/temp-database';
import { ADMIN_KEY, createTestApp } from '../helpers/test-app';

const available = inject('databaseAvailable');

describe.runIf(available)('admin catalog (PLAN §5.5, §8)', () => {
  let app: NestExpressApplication;
  let db: Database;
  let drop: () => Promise<void>;
  let originalUrl: string | undefined;
  let owner: string;
  let catalogManager: string;
  let viewer: string;
  let agent: string;

  const api = (method: 'get' | 'post' | 'patch' | 'delete', path: string, token = owner) =>
    request(app.getHttpServer())
      [method](path)
      .set('x-mm-bff-key', ADMIN_KEY)
      .set('authorization', `Bearer ${token}`);

  const categoriesList = async () =>
    (await api('get', '/v1/admin/categories').expect(200)).body.data as AdminCategory[];
  const categoryAt = async (path: string) => {
    const found = (await categoriesList()).find((c) => c.path === path);
    if (!found) throw new Error(`No category at ${path}`);
    return found;
  };

  const simpleProduct = (categoryId: string, overrides: Record<string, unknown> = {}) => ({
    title: 'Wooden stacking rainbow',
    primaryCategoryId: categoryId,
    description: 'Calm colours.\n\n- Smooth edges\n- <b>Non-toxic</b> paint',
    variants: [
      {
        sku: `RAIN-${Math.random().toString(36).slice(2, 7)}`,
        priceMinor: 249_900,
        initialStock: 12,
      },
    ],
    ...overrides,
  });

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
    catalogManager = (await adminWithToken(app, 'catalog_manager')).token;
    viewer = (await adminWithToken(app, 'viewer')).token;
    agent = (await adminWithToken(app, 'order_agent')).token;
  }, 90_000);

  afterAll(async () => {
    await app?.close();
    process.env.DATABASE_URL = originalUrl;
    await drop?.();
  });

  beforeEach(() => {
    (app.get(RATE_LIMITER) as MemoryRateLimiter).reset();
  });

  describe('categories', () => {
    it('lists the seeded tree depth-first with product counts', async () => {
      const list = await categoriesList();
      expect(list.length).toBeGreaterThan(30);
      const seen = new Set<string>();
      for (const category of list) {
        if (category.parentId) expect(seen.has(category.parentId)).toBe(true);
        seen.add(category.id);
        expect(category.depth).toBeLessThanOrEqual(3);
      }
      const toys = list.find((c) => c.path === 'mini-world/toys-and-games');
      expect(toys).toMatchObject({ depth: 2, audience: 'mini', productCount: 0 });
    });

    it('creates subcategories that inherit the audience, at most three levels deep', async () => {
      const toys = await categoryAt('mini-world/toys-and-games');
      const created = await api('post', '/v1/admin/categories', catalogManager)
        .send({ parentId: toys.id, name: 'Wooden Toys', audience: 'home' })
        .expect(201);
      expect(created.body).toMatchObject({
        path: 'mini-world/toys-and-games/wooden-toys',
        depth: 3,
        audience: 'mini',
      });

      const tooDeep = await api('post', '/v1/admin/categories')
        .send({ parentId: created.body.id, name: 'Puzzles' })
        .expect(400);
      expect(tooDeep.body.errors[0]).toMatchObject({ path: 'parentId' });

      const duplicate = await api('post', '/v1/admin/categories')
        .send({ parentId: toys.id, name: 'Wooden toys!' })
        .expect(409);
      expect(duplicate.body.errors[0]).toMatchObject({ path: 'slug' });
    });

    it('moves a subtree, rewriting paths and depths and leaving redirects', async () => {
      const kitchen = await categoryAt('kitchen-and-dining');
      const created = await api('post', '/v1/admin/categories')
        .send({ parentId: null, name: 'Seasonal' })
        .expect(201);
      const child = await api('post', '/v1/admin/categories')
        .send({ parentId: created.body.id, name: 'Ramadan Kitchen' })
        .expect(201);

      const moved = await api('post', `/v1/admin/categories/${created.body.id}/move`)
        .send({ parentId: kitchen.id, position: 0 })
        .expect(200);
      expect(moved.body).toMatchObject({
        path: 'kitchen-and-dining/seasonal',
        depth: 2,
        sortOrder: 0,
        audience: kitchen.audience,
      });
      expect((await categoryAt('kitchen-and-dining/seasonal/ramadan-kitchen')).depth).toBe(3);
      const redirects = await db
        .select()
        .from(slugRedirects)
        .where(eq(slugRedirects.entityType, 'category'));
      expect(redirects).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            fromPath: '/c/seasonal',
            toPath: '/c/kitchen-and-dining/seasonal',
          }),
          expect.objectContaining({
            fromPath: '/c/seasonal/ramadan-kitchen',
            toPath: '/c/kitchen-and-dining/seasonal/ramadan-kitchen',
          }),
        ]),
      );

      // Into its own subtree, or deeper than three levels: refused.
      await api('post', `/v1/admin/categories/${created.body.id}/move`)
        .send({ parentId: child.body.id, position: 0 })
        .expect(400);
      const toys = await categoryAt('mini-world/toys-and-games');
      const deep = await api('post', `/v1/admin/categories/${created.body.id}/move`)
        .send({ parentId: toys.id, position: 0 })
        .expect(400);
      expect(deep.body.detail).toMatch(/deeper than 3/);
    });

    it('renames without changing the URL, and changes it only when the slug is edited', async () => {
      const gifts = await categoryAt('gifts-and-occasions');
      const renamed = await api('patch', `/v1/admin/categories/${gifts.id}`)
        .send({ name: 'Gifts & Celebrations' })
        .expect(200);
      expect(renamed.body).toMatchObject({
        name: 'Gifts & Celebrations',
        path: 'gifts-and-occasions',
      });

      const reslugged = await api('patch', `/v1/admin/categories/${gifts.id}`)
        .send({ slug: 'gifts' })
        .expect(200);
      expect(reslugged.body.path).toBe('gifts');
      expect((await categoriesList()).some((c) => c.path.startsWith('gifts-and-occasions'))).toBe(
        false,
      );
    });

    it('deletes only empty categories', async () => {
      const mama = await categoryAt('mama-care');
      await api('delete', `/v1/admin/categories/${mama.id}`).expect(409);
      const empty = await api('post', '/v1/admin/categories')
        .send({ parentId: null, name: 'Temporary' })
        .expect(201);
      await api('delete', `/v1/admin/categories/${empty.body.id}`).expect(204);
    });

    it('lets viewers read the tree but not change it', async () => {
      await api('get', '/v1/admin/categories', viewer).expect(200);
      await api('post', '/v1/admin/categories', viewer)
        .send({ parentId: null, name: 'Nope' })
        .expect(403);
    });
  });

  describe('products', () => {
    it('creates a draft with opening stock in the ledger, an escaped description and an audit entry', async () => {
      const toys = await categoryAt('mini-world/toys-and-games');
      const response = await api('post', '/v1/admin/products', catalogManager)
        .send(simpleProduct(toys.id))
        .expect(201);
      const product = response.body as AdminProduct;
      expect(product).toMatchObject({
        status: 'draft',
        slug: 'wooden-stacking-rainbow',
        primaryCategoryId: toys.id,
        version: 1,
      });
      expect(product.variants[0]).toMatchObject({ stockOnHand: 12, title: 'Default' });

      const [movement] = await db
        .select()
        .from(inventoryMovements)
        .where(eq(inventoryMovements.variantId, product.variants[0]!.id));
      expect(movement).toMatchObject({
        delta: 12,
        reason: 'initial_stock',
        stockAfter: 12,
        actorType: 'admin',
      });

      const [row] = await db
        .select({ html: products.descriptionHtml })
        .from(products)
        .where(eq(products.id, product.id));
      expect(row?.html).toBe(
        '<p>Calm colours.</p><ul><li>Smooth edges</li><li>&lt;b&gt;Non-toxic&lt;/b&gt; paint</li></ul>',
      );
      const audit = await db
        .select()
        .from(auditLogs)
        .where(and(eq(auditLogs.entityId, product.id), eq(auditLogs.action, 'product.create')));
      expect(audit).toHaveLength(1);

      // Same title again → the next free web address.
      const second = await api('post', '/v1/admin/products')
        .send(simpleProduct(toys.id))
        .expect(201);
      expect(second.body.slug).toBe('wooden-stacking-rainbow-2');
    });

    it('builds variants from options and refuses SKUs used by another product', async () => {
      const wear = await categoryAt('mini-world/kids-and-baby-wear/toddler-wear');
      const created = await api('post', '/v1/admin/products')
        .send({
          title: 'Cotton romper',
          primaryCategoryId: wear.id,
          ageGroups: ['toddler', 'toddler'],
          options: [
            { name: 'Size', values: ['1-2Y', '2-3Y'] },
            { name: 'Colour', values: ['Mint'] },
          ],
          variants: [
            {
              sku: 'romper-12-mint',
              priceMinor: 1_299_00,
              optionValues: { Size: '1-2Y', Colour: 'Mint' },
            },
            {
              sku: 'romper-23-mint',
              priceMinor: 1_399_00,
              optionValues: { Size: '2-3Y', Colour: 'Mint' },
            },
          ],
        })
        .expect(201);
      expect(created.body.ageGroups).toEqual(['toddler']);
      expect(
        created.body.variants.map((v: { title: string; sku: string }) => [v.title, v.sku]),
      ).toEqual([
        ['1-2Y / Mint', 'ROMPER-12-MINT'],
        ['2-3Y / Mint', 'ROMPER-23-MINT'],
      ]);

      const clash = await api('post', '/v1/admin/products')
        .send(
          simpleProduct(wear.id, {
            title: 'Another romper',
            variants: [{ sku: 'ROMPER-23-MINT', priceMinor: 999_00 }],
          }),
        )
        .expect(409);
      expect(clash.body.errors[0]).toMatchObject({ path: 'variants.0.sku' });
    });

    it('saves with optimistic concurrency, keeping stock and variant history intact', async () => {
      const baby = await categoryAt('mini-world/baby-care');
      const created = (
        await api('post', '/v1/admin/products')
          .send({
            ...simpleProduct(baby.id, { title: 'Bottle warmer' }),
            options: [{ name: 'Plug', values: ['UK', 'EU'] }],
            variants: [
              {
                sku: 'WARM-UK',
                priceMinor: 3_499_00,
                optionValues: { Plug: 'UK' },
                initialStock: 5,
              },
              { sku: 'WARM-EU', priceMinor: 3_499_00, optionValues: { Plug: 'EU' } },
            ],
          })
          .expect(201)
      ).body as AdminProduct;
      const [uk, eu] = created.variants;

      const input = {
        title: 'Bottle warmer pro',
        primaryCategoryId: baby.id,
        options: [{ name: 'Plug', values: ['UK', 'US'] }],
        variants: [
          {
            id: uk!.id,
            sku: 'WARM-UK',
            priceMinor: 3_299_00,
            salePriceMinor: 2_999_00,
            optionValues: { Plug: 'UK' },
            initialStock: 99,
          },
          { sku: 'WARM-US', priceMinor: 3_499_00, optionValues: { Plug: 'US' }, initialStock: 2 },
        ],
      };
      const saved = (
        await api('patch', `/v1/admin/products/${created.id}`)
          .send({ expectedVersion: 1, product: input })
          .expect(200)
      ).body as AdminProduct;
      expect(saved).toMatchObject({
        version: 2,
        title: 'Bottle warmer pro',
        slug: 'bottle-warmer',
      });
      expect(saved.variants.map((v) => [v.sku, v.stockOnHand, v.salePriceMinor])).toEqual([
        ['WARM-UK', 5, 2_999_00], // opening stock is ignored for existing variants
        ['WARM-US', 2, null],
      ]);
      // The EU variant had no stock history, so it is gone rather than turned off.
      expect(await db.select().from(productVariants).where(eq(productVariants.id, eu!.id))).toEqual(
        [],
      );

      const stale = await api('patch', `/v1/admin/products/${created.id}`)
        .send({ expectedVersion: 1, product: input })
        .expect(409);
      expect(stale.body.code).toBe('STALE_VERSION');

      // Removing a variant with stock history turns it off instead.
      const usOnly = {
        ...input,
        options: [{ name: 'Plug', values: ['US'] }],
        variants: [
          {
            id: saved.variants[1]!.id,
            sku: 'WARM-US',
            priceMinor: 3_499_00,
            optionValues: { Plug: 'US' },
          },
        ],
      };
      const trimmed = (
        await api('patch', `/v1/admin/products/${created.id}`)
          .send({ expectedVersion: 2, product: usOnly })
          .expect(200)
      ).body as AdminProduct;
      const [ukRow] = await db.select().from(productVariants).where(eq(productVariants.id, uk!.id));
      expect(ukRow).toMatchObject({ isActive: false, stockOnHand: 5 });
      expect(trimmed.variants.find((v) => v.id === uk!.id)?.isActive).toBe(false);
    });

    it('publishes, archives and restores, redirecting renamed live products', async () => {
      const home = await categoryAt('home-and-living');
      const product = (
        await api('post', '/v1/admin/products')
          .send(simpleProduct(home.id, { title: 'Linen cushion' }))
          .expect(201)
      ).body as AdminProduct;

      await api('post', `/v1/admin/products/${product.id}/publish`, agent)
        .send({ expectedVersion: 1 })
        .expect(403);
      const live = (
        await api('post', `/v1/admin/products/${product.id}/publish`)
          .send({ expectedVersion: 1 })
          .expect(200)
      ).body as AdminProduct;
      expect(live.status).toBe('active');
      expect(live.publishedAt).not.toBeNull();

      await api('patch', `/v1/admin/products/${product.id}`)
        .send({
          expectedVersion: live.version,
          product: {
            ...simpleProduct(home.id, { title: 'Linen cushion' }),
            slug: 'linen-cushion-cover',
            variants: [
              { id: live.variants[0]!.id, sku: live.variants[0]!.sku, priceMinor: 1_999_00 },
            ],
          },
        })
        .expect(200);
      const [redirect] = await db
        .select()
        .from(slugRedirects)
        .where(eq(slugRedirects.fromPath, '/p/linen-cushion'));
      expect(redirect?.toPath).toBe('/p/linen-cushion-cover');

      await api('post', `/v1/admin/products/${product.id}/restore`)
        .send({ expectedVersion: 3 })
        .expect(409);
      const archived = await api('post', `/v1/admin/products/${product.id}/archive`)
        .send({ expectedVersion: 3 })
        .expect(200);
      const restored = await api('post', `/v1/admin/products/${product.id}/restore`)
        .send({ expectedVersion: archived.body.version })
        .expect(200);
      expect(restored.body.status).toBe('draft');
    });

    it('searches and filters the product list', async () => {
      const kitchen = await categoryAt('kitchen-and-dining');
      const product = (
        await api('post', '/v1/admin/products')
          .send(
            simpleProduct(kitchen.id, {
              title: 'Glass spice jars',
              variants: [{ sku: 'JAR-SET-6', priceMinor: 1_850_00 }],
            }),
          )
          .expect(201)
      ).body as AdminProduct;

      const byTitle = await api('get', '/v1/admin/products?q=spice', agent).expect(200);
      expect(byTitle.body.data.map((p: { id: string }) => p.id)).toEqual([product.id]);
      expect(byTitle.body.data[0]).toMatchObject({
        sku: 'JAR-SET-6',
        stockTotal: 0,
        lowStock: true,
        priceMinMinor: 1_850_00,
        primaryCategory: { id: kitchen.id },
      });

      const bySku = await api('get', '/v1/admin/products?q=jar-set').expect(200);
      expect(bySku.body.data).toHaveLength(1);
      const out = await api('get', `/v1/admin/products?stock=out&categoryId=${kitchen.id}`).expect(
        200,
      );
      expect(out.body.data.map((p: { id: string }) => p.id)).toContain(product.id);
      const drafts = await api('get', '/v1/admin/products?status=active&q=spice').expect(200);
      expect(drafts.body.data).toEqual([]);

      const paged = await api('get', '/v1/admin/products?pageSize=2&page=1&sort=title').expect(200);
      expect(paged.body.meta).toMatchObject({ page: 1, pageSize: 2 });
      expect(paged.body.meta.total).toBeGreaterThan(2);

      await api('post', '/v1/admin/products', agent).send(simpleProduct(kitchen.id)).expect(403);
      await api('get', '/v1/admin/products?sort=price').expect(400);
    });
  });
});
