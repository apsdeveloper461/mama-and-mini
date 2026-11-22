import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { AdminProduct, StoreHome, StoreSite } from '@mm/contracts';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { RATE_LIMITER } from '../../src/common/rate-limit/rate-limiter';
import type { MemoryRateLimiter } from '../../src/common/rate-limit/rate-limiter';
import { DATABASE, type Database } from '../../src/database/database.module';
import { runMigrations } from '../../src/database/migrate';
import { seedReference } from '../../src/database/seeds/seed-reference';
import { revalidationSignature } from '../../src/modules/storefront/storefront-revalidator';
import { adminWithToken } from '../helpers/admin-session';
import { createTempDatabase } from '../helpers/temp-database';
import { ADMIN_KEY, createTestApp } from '../helpers/test-app';

const available = inject('databaseAvailable');
const SECRET = 'test-revalidate-secret-0123456789abcdef';

interface Refresh {
  tags: string[];
  headers: IncomingHttpHeaders;
  body: string;
}

describe.runIf(available)('public store API (PLAN §5.4, §7.1)', () => {
  let app: NestExpressApplication;
  let drop: () => Promise<void>;
  let storefront: Server;
  const refreshes: Refresh[] = [];
  const saved: Record<string, string | undefined> = {};
  let owner: string;
  let catalogManager: string;
  let agent: string;
  let categoryId: string;

  const admin = (method: 'get' | 'post' | 'patch' | 'put', path: string, token = owner) =>
    request(app.getHttpServer())
      [method](path)
      .set('x-mm-bff-key', ADMIN_KEY)
      .set('authorization', `Bearer ${token}`);
  const store = (path: string) => request(app.getHttpServer()).get(path);

  async function product(
    title: string,
    variants: Array<Record<string, unknown>>,
    extra: Record<string, unknown> = {},
    publish = true,
  ): Promise<AdminProduct> {
    const created = (
      await admin('post', '/v1/admin/products')
        .send({ title, primaryCategoryId: categoryId, variants, ...extra })
        .expect(201)
    ).body as AdminProduct;
    if (!publish) return created;
    return (
      await admin('post', `/v1/admin/products/${created.id}/publish`)
        .send({ expectedVersion: created.version })
        .expect(200)
    ).body as AdminProduct;
  }

  beforeAll(async () => {
    storefront = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk: Buffer) => (body += chunk.toString()));
      req.on('end', () => {
        refreshes.push({
          tags: (JSON.parse(body) as { tags: string[] }).tags,
          headers: req.headers,
          body,
        });
        res.writeHead(200, { 'content-type': 'application/json' }).end('{"revalidated":true}');
      });
    });
    await new Promise<void>((resolve) => storefront.listen(0, '127.0.0.1', resolve));
    const { port } = storefront.address() as AddressInfo;

    const temp = await createTempDatabase();
    drop = temp.drop;
    await runMigrations(temp.url);
    for (const key of ['DATABASE_URL', 'STOREFRONT_REVALIDATE_URL', 'REVALIDATE_SECRET']) {
      saved[key] = process.env[key];
    }
    process.env.DATABASE_URL = temp.url;
    process.env.STOREFRONT_REVALIDATE_URL = `http://127.0.0.1:${port}/api/revalidate`;
    process.env.REVALIDATE_SECRET = SECRET;
    app = await createTestApp();
    await seedReference(app.get<Database>(DATABASE));
    owner = (await adminWithToken(app, 'owner')).token;
    catalogManager = (await adminWithToken(app, 'catalog_manager')).token;
    agent = (await adminWithToken(app, 'order_agent')).token;
    const categories = (await admin('get', '/v1/admin/categories').expect(200)).body.data as Array<{
      id: string;
      path: string;
    }>;
    categoryId = categories.find((c) => c.path === 'mini-world/toys-and-games')!.id;
  }, 90_000);

  afterAll(async () => {
    await app?.close();
    await new Promise((resolve) => storefront?.close(resolve));
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await drop?.();
  });

  beforeEach(() => {
    (app.get(RATE_LIMITER) as MemoryRateLimiter).reset();
  });

  it('fills the home page rows with live, honestly priced products only', async () => {
    const swaddle = await product(
      'Muslin swaddle',
      [
        {
          sku: 'SWADDLE-S',
          priceMinor: 1_450_00,
          salePriceMinor: 1_160_00,
          optionValues: { Size: 'Small' },
          initialStock: 4,
        },
        { sku: 'SWADDLE-L', priceMinor: 1_650_00, optionValues: { Size: 'Large' } },
      ],
      { isPopular: true, options: [{ name: 'Size', values: ['Small', 'Large'] }] },
    );
    const rattle = await product('Wooden rattle', [
      { sku: 'RATTLE-1', priceMinor: 850_00, initialStock: 5 },
    ]);
    const soldOut = await product('Teething ring', [
      { sku: 'TEETH-1', priceMinor: 650_00, initialStock: 0 },
    ]);
    await product(
      'Draft blanket',
      [{ sku: 'BLANKET-1', priceMinor: 900_00, initialStock: 2 }],
      {
        isPopular: true,
      },
      false,
    );

    const home = (await store('/v1/store/home').expect(200)).body as StoreHome;

    expect(home.bestsellers.map((card) => card.slug)).toEqual([swaddle.slug]);
    expect(home.bestsellers[0]).toMatchObject({
      title: 'Muslin swaddle',
      priceMinor: 1_160_00,
      compareAtMinor: 1_450_00,
      discountPercent: 20,
      inStock: true,
      isNew: true,
      isBestseller: true,
      hasOptions: true,
      image: null,
    });
    // Under Rs 999 lists only what can actually be bought now.
    expect(home.underRs999.map((card) => card.slug)).toEqual([rattle.slug]);
    expect(home.newArrivals.map((card) => card.slug).sort()).toEqual(
      [swaddle.slug, rattle.slug, soldOut.slug].sort(),
    );
    expect(home.newArrivals.find((card) => card.slug === soldOut.slug)?.inStock).toBe(false);
    expect(JSON.stringify(home)).not.toContain('Draft blanket');
  });

  it('serves menus, the announcement and only the confirmed trust claims', async () => {
    const site = (await store('/v1/store/site').expect(200)).body as StoreSite;
    const mini = site.categories.find((c) => c.path === 'mini-world');
    expect(mini?.audience).toBe('mini');
    expect(mini?.children.map((c) => c.path)).toContain('mini-world/toys-and-games');
    expect(site.announcement).toBeNull();
    expect(site.trustClaims).toEqual([]);

    await admin('put', '/v1/admin/settings/trust-claims')
      .send({
        cashOnDelivery: true,
        openAndCheck: false,
        easyReturns: true,
        nationwideDelivery: true,
        whatsappSupport: false,
        customerPhotos: false,
      })
      .expect(200);
    await admin('put', '/v1/admin/content/announcement', catalogManager)
      .send({
        enabled: true,
        text: 'Free delivery over Rs 3,000',
        href: '/collections/under-rs-999',
      })
      .expect(200);

    const categories = (await admin('get', '/v1/admin/categories').expect(200)).body.data as Array<{
      id: string;
      path: string;
    }>;
    const babyCare = categories.find((c) => c.path === 'mini-world/baby-care')!;
    await admin('patch', `/v1/admin/categories/${babyCare.id}`)
      .send({ isVisible: false })
      .expect(200);

    const updated = (await store('/v1/store/site').expect(200)).body as StoreSite;
    expect(updated.trustClaims).toEqual(['cashOnDelivery', 'easyReturns', 'nationwideDelivery']);
    expect(updated.announcement).toEqual({
      text: 'Free delivery over Rs 3,000',
      href: '/collections/under-rs-999',
    });
    const paths = JSON.stringify(updated.categories);
    expect(paths).not.toContain('mini-world/baby-care');
    expect(paths).not.toContain('mini-world/baby-care/diapering');
  });

  it('keeps trust claims for owners and checks announcement content', async () => {
    const claims = {
      cashOnDelivery: true,
      openAndCheck: true,
      easyReturns: true,
      nationwideDelivery: true,
      whatsappSupport: true,
      customerPhotos: true,
    };
    await admin('put', '/v1/admin/settings/trust-claims', catalogManager).send(claims).expect(403);
    await admin('get', '/v1/admin/content/announcement', agent).expect(403);

    const empty = await admin('put', '/v1/admin/content/announcement')
      .send({ enabled: true, text: '', href: '' })
      .expect(400);
    expect(empty.body.errors[0].path).toBe('text');
    await admin('put', '/v1/admin/content/announcement')
      .send({ enabled: true, text: 'Eid sale', href: 'https://elsewhere.example' })
      .expect(400);
    await admin('put', '/v1/admin/settings/trust-claims')
      .send({ ...claims, freeShipping: true })
      .expect(400);

    const off = await admin('put', '/v1/admin/content/announcement')
      .send({ enabled: false, text: '', href: '' })
      .expect(200);
    expect(off.body).toEqual({ enabled: false, text: '', href: '' });
    expect((await store('/v1/store/site').expect(200)).body.announcement).toBeNull();
  });

  it('asks the storefront to refresh, signed, when customers would see a change', async () => {
    refreshes.length = 0;
    const toy = await product('Stacking cups', [
      { sku: 'CUPS-1', priceMinor: 1_200_00, initialStock: 3 },
    ]);
    await expect.poll(() => refreshes.flatMap((r) => r.tags)).toContain(`product:${toy.slug}`);

    const refresh = refreshes.find((r) => r.tags.includes(`product:${toy.slug}`))!;
    expect(refresh.tags).toEqual(expect.arrayContaining(['catalog', 'home']));
    const timestamp = String(refresh.headers['x-mm-timestamp']);
    expect(refresh.headers['x-mm-signature']).toBe(
      revalidationSignature(SECRET, timestamp, refresh.body),
    );

    // Stock decides the sold-out badge, so adjusting it refreshes the product too.
    refreshes.length = 0;
    await admin('post', `/v1/admin/inventory/${toy.variants[0]!.id}/adjustments`)
      .send({ reason: 'damage', delta: -3, note: 'Cracked in transit' })
      .expect(201);
    await expect.poll(() => refreshes.flatMap((r) => r.tags)).toContain(`product:${toy.slug}`);

    // Drafts aren't in the store, so editing one refreshes nothing.
    refreshes.length = 0;
    const draft = await product('Bath toys', [{ sku: 'BATH-1', priceMinor: 700_00 }], {}, false);
    await admin('post', `/v1/admin/inventory/${draft.variants[0]!.id}/adjustments`)
      .send({ reason: 'manual_restock', delta: 5, note: 'New delivery' })
      .expect(201);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(refreshes).toEqual([]);
  });
});
