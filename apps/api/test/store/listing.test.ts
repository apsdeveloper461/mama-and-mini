import type { NestExpressApplication } from '@nestjs/platform-express';
import type {
  StoreCityList,
  StoreDeliveryEstimate,
  StoreProductDetail,
  StoreSitemap,
  AdminProduct,
  StoreCategory,
  StoreProductList,
  StoreSuggestions,
} from '@mm/contracts';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { RATE_LIMITER } from '../../src/common/rate-limit/rate-limiter';
import type { MemoryRateLimiter } from '../../src/common/rate-limit/rate-limiter';
import { eq } from 'drizzle-orm';
import { DATABASE, type Database } from '../../src/database/database.module';
import { runMigrations } from '../../src/database/migrate';
import { shippingRates, shippingZones } from '../../src/database/schema';
import { seedReference } from '../../src/database/seeds/seed-reference';
import { adminWithToken } from '../helpers/admin-session';
import { createTempDatabase } from '../helpers/temp-database';
import { ADMIN_KEY, createTestApp } from '../helpers/test-app';

const available = inject('databaseAvailable');

describe.runIf(available)('store listings and search (PLAN §5.4, §9.2)', () => {
  let app: NestExpressApplication;
  let drop: () => Promise<void>;
  let originalUrl: string | undefined;
  let owner: string;
  const category = new Map<string, string>();

  const admin = (method: 'get' | 'post' | 'patch', path: string) =>
    request(app.getHttpServer())
      [method](path)
      .set('x-mm-bff-key', ADMIN_KEY)
      .set('authorization', `Bearer ${owner}`);
  const store = (path: string) => request(app.getHttpServer()).get(path);
  const list = async (query: string) =>
    (await store(`/v1/store/products?${query}`).expect(200)).body as StoreProductList;
  const titles = (result: StoreProductList) => result.data.map((card) => card.title);

  async function product(input: Record<string, unknown>, publish = true): Promise<AdminProduct> {
    const created = (await admin('post', '/v1/admin/products').send(input).expect(201))
      .body as AdminProduct;
    if (!publish) return created;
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
    const rows = (await admin('get', '/v1/admin/categories').expect(200)).body.data as Array<{
      id: string;
      path: string;
    }>;
    for (const row of rows) category.set(row.path, row.id);
    const id = (path: string) => {
      const found = category.get(path);
      if (!found) throw new Error(`Seed category ${path} missing`);
      return found;
    };

    await product({
      title: 'Wooden rattle',
      primaryCategoryId: id('mini-world/toys-and-games/educational-toys'),
      ageGroups: ['newborn', 'toddler'],
      isPopular: true,
      variants: [{ sku: 'RATTLE-1', priceMinor: 850_00, initialStock: 5 }],
    });
    await product({
      title: 'Bunny soft toy',
      primaryCategoryId: id('mini-world/toys-and-games/soft-toys'),
      ageGroups: ['toddler'],
      variants: [
        { sku: 'BUNNY-1', priceMinor: 1_800_00, salePriceMinor: 1_500_00, initialStock: 2 },
      ],
    });
    await product({
      title: 'Baby bath set',
      primaryCategoryId: id('mini-world/baby-care/bath-and-hygiene'),
      ageGroups: ['newborn'],
      variants: [{ sku: 'BATH-1', priceMinor: 3_200_00, initialStock: 0 }],
    });
    await product({
      title: 'Woven storage basket',
      primaryCategoryId: id('home-and-living/storage-and-organizers'),
      isFeatured: true,
      variants: [{ sku: 'BASKET-1', priceMinor: 2_600_00, initialStock: 4 }],
    });
    await product(
      {
        title: 'Draft rattle',
        primaryCategoryId: id('mini-world/toys-and-games/educational-toys'),
        variants: [{ sku: 'DRAFT-1', priceMinor: 500_00, initialStock: 9 }],
      },
      false,
    );
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    process.env.DATABASE_URL = originalUrl;
    await drop?.();
  });

  beforeEach(() => {
    (app.get(RATE_LIMITER) as MemoryRateLimiter).reset();
  });

  it('lists a category and everything below it, sold-out last, with counts per option', async () => {
    const result = await list('category=mini-world');
    expect(titles(result)).toEqual(['Wooden rattle', 'Bunny soft toy', 'Baby bath set']);
    expect(result.meta).toEqual({ page: 1, pageSize: 24, total: 3, totalPages: 1 });

    const counts = Object.fromEntries(result.facets.categories.map((c) => [c.path, c.count]));
    expect(counts['mini-world/toys-and-games']).toBe(2);
    expect(counts['mini-world/baby-care']).toBe(1);
    expect(counts['mini-world/kids-accessories']).toBe(0);
    expect(result.facets.ageGroups).toEqual([
      { value: 'newborn', count: 2 },
      { value: 'toddler', count: 2 },
      { value: 'little_kids', count: 0 },
      { value: 'big_kids', count: 0 },
    ]);
    expect(result.facets.priceRanges).toEqual([
      { id: '0-999', count: 1 },
      { id: '1000-2499', count: 1 },
      { id: '2500-4999', count: 1 },
      { id: '5000-', count: 0 },
    ]);
    expect(result.facets.inStock).toBe(2);
    expect(result.facets.onSale).toBe(1);
  });

  it('filters by age, price, stock and sale; each count ignores only its own filter', async () => {
    const toddler = await list('category=mini-world&age=toddler');
    expect(titles(toddler)).toEqual(['Wooden rattle', 'Bunny soft toy']);
    // Other ages stay countable so shoppers can widen their choice…
    expect(toddler.facets.ageGroups.find((a) => a.value === 'newborn')?.count).toBe(2);
    // …while price counts respect the age already chosen.
    expect(toddler.facets.priceRanges.find((r) => r.id === '2500-4999')?.count).toBe(0);

    expect(titles(await list('priceMin=1000&priceMax=2499'))).toEqual(['Bunny soft toy']);
    expect(titles(await list('onSale=true'))).toEqual(['Bunny soft toy']);
    expect(titles(await list('category=mini-world&inStock=true&sort=price_desc'))).toEqual([
      'Bunny soft toy',
      'Wooden rattle',
    ]);
    expect(titles(await list('sort=price_asc'))).toEqual([
      'Wooden rattle',
      'Bunny soft toy',
      'Woven storage basket',
      'Baby bath set',
    ]);
    // Featured first by default; drafts never appear.
    const everything = await list('');
    expect(titles(everything)[0]).toBe('Woven storage basket');
    expect(JSON.stringify(everything)).not.toContain('Draft rattle');
    expect(everything.facets.categories.map((c) => c.path)).toContain('home-and-living');
  });

  it('pages through results', async () => {
    const first = await list('category=mini-world&pageSize=2');
    expect(first.meta).toEqual({ page: 1, pageSize: 2, total: 3, totalPages: 2 });
    const second = await list('category=mini-world&pageSize=2&page=2');
    expect(titles(second)).toEqual(['Baby bath set']);
  });

  it('refuses filters it does not understand', async () => {
    await store('/v1/store/products?priceMin=500&priceMax=100').expect(400);
    await store('/v1/store/products?age=teen').expect(400);
    await store('/v1/store/products?sort=random').expect(400);
    await store('/v1/store/products?category=../admin').expect(400);
    await store('/v1/store/products?category=no-such-place').expect(404);
    await store('/v1/store/products?collection=no-such-deal').expect(404);
  });

  it('searches titles by prefix, close misspellings and category names', async () => {
    expect(titles(await list('q=ratt'))).toEqual(['Wooden rattle']);
    expect(titles(await list('q=ratle'))).toEqual(['Wooden rattle']);
    expect(titles(await list('q=basket%20woven'))).toEqual(['Woven storage basket']);
    // "Toys" isn't in either title, but both sit in a "… Toys" category.
    expect(titles(await list('q=toys')).sort()).toEqual(['Bunny soft toy', 'Wooden rattle']);
    expect(titles(await list('q=zzzz'))).toEqual([]);

    const suggestions = (await store('/v1/store/search/suggest?q=rat').expect(200))
      .body as StoreSuggestions;
    expect(suggestions.products).toEqual([
      { slug: 'wooden-rattle', title: 'Wooden rattle', priceMinor: 850_00, imageUrl: null },
    ]);
    const toyCategories = (await store('/v1/store/search/suggest?q=toys').expect(200))
      .body as StoreSuggestions;
    expect(toyCategories.categories.map((c) => c.path)).toContain('mini-world/toys-and-games');
    await store('/v1/store/search/suggest?q=r').expect(400);
  });

  it('serves categories with their trail, and collections by their rules', async () => {
    const toys = (await store('/v1/store/categories/mini-world/toys-and-games').expect(200))
      .body as StoreCategory;
    expect(toys).toMatchObject({
      name: 'Toys & Games',
      audience: 'mini',
      ancestors: [{ name: 'Mini World', path: 'mini-world' }],
    });
    expect(toys.children.map((c) => c.path)).toContain('mini-world/toys-and-games/soft-toys');
    await store('/v1/store/categories/mini-world/nothing-here').expect(404);

    expect((await store('/v1/store/collections/under-rs-999').expect(200)).body).toMatchObject({
      slug: 'under-rs-999',
      title: 'Under Rs 999',
    });
    expect(titles(await list('collection=under-rs-999'))).toEqual(['Wooden rattle']);
    expect(titles(await list('collection=bestsellers'))).toEqual(['Wooden rattle']);
    // Each page reports the order it used and its own default.
    expect((await list('collection=new-arrivals')).sort).toEqual({
      applied: 'newest',
      default: 'newest',
    });
    expect((await list('q=rattle&sort=price_asc')).sort).toEqual({
      applied: 'price_asc',
      default: 'relevance',
    });
    expect(titles(await list('collection=bundle-offers'))).toEqual([]);

    // Hiding a category hides it and everything under it from the store.
    await admin('patch', `/v1/admin/categories/${category.get('mini-world/baby-care')}`)
      .send({ isVisible: false })
      .expect(200);
    await store('/v1/store/categories/mini-world/baby-care/bath-and-hygiene').expect(404);
    await store('/v1/store/products?category=mini-world/baby-care').expect(404);
  });

  it('points renamed category addresses at their new home', async () => {
    const party = category.get('gifts-and-occasions/birthday-and-party-decor')!;
    await admin('patch', `/v1/admin/categories/${party}`).send({ slug: 'party-decor' }).expect(200);
    const moved = await store(
      '/v1/store/redirects?path=/c/gifts-and-occasions/birthday-and-party-decor',
    ).expect(200);
    expect(moved.body).toEqual({ to: '/c/gifts-and-occasions/party-decor' });
    await store('/v1/store/redirects?path=/c/never-existed').expect(404);
    await store('/v1/store/redirects?path=https://elsewhere.example').expect(400);
  });

  it('serves a product page with honest prices, stock and related products', async () => {
    const bunny = (await store('/v1/store/products/bunny-soft-toy').expect(200))
      .body as StoreProductDetail;
    expect(bunny).toMatchObject({
      title: 'Bunny soft toy',
      ageGroups: ['toddler'],
      category: { path: 'mini-world/toys-and-games/soft-toys', audience: 'mini' },
      isNew: true,
      isBestseller: false,
    });
    expect(bunny.breadcrumb.map((step) => step.path)).toEqual([
      'mini-world',
      'mini-world/toys-and-games',
      'mini-world/toys-and-games/soft-toys',
    ]);
    // Two left with an alert at three: the page may say "Only 2 left".
    expect(bunny.variants).toEqual([
      expect.objectContaining({
        priceMinor: 1_500_00,
        compareAtMinor: 1_800_00,
        discountPercent: 17,
        inStock: true,
        fewLeft: 2,
      }),
    ]);
    // Its own shelf is thin, so related products come from the rest of Mini World, in stock only.
    expect(bunny.related.map((card) => card.title)).toEqual(['Wooden rattle']);

    await store('/v1/store/products/draft-rattle').expect(404);
    await store('/v1/store/products/NOT_A_SLUG').expect(404);
  });

  it("sends an archived product's address to its category", async () => {
    const list = (await admin('get', '/v1/admin/products?q=basket').expect(200)).body as {
      data: Array<{ id: string }>;
    };
    const basket = (await admin('get', `/v1/admin/products/${list.data[0]!.id}`).expect(200))
      .body as AdminProduct;
    await admin('post', `/v1/admin/products/${basket.id}/archive`)
      .send({ expectedVersion: basket.version })
      .expect(200);
    await store('/v1/store/products/woven-storage-basket').expect(404);
    const moved = await store('/v1/store/redirects?path=/p/woven-storage-basket').expect(200);
    expect(moved.body).toEqual({ to: '/c/home-and-living/storage-and-organizers' });
  });

  it('lists delivery cities and estimates only once a rate is confirmed', async () => {
    const { cities } = (await store('/v1/store/shipping/cities').expect(200)).body as StoreCityList;
    const lahore = cities.find((city) => city.name === 'Lahore')!;
    expect(lahore.region).toBe('Punjab');

    const before = (await store(`/v1/store/shipping/estimate?city=${lahore.id}`).expect(200))
      .body as StoreDeliveryEstimate;
    expect(before).toEqual({
      city: { id: lahore.id, name: 'Lahore' },
      available: false,
      feeMinor: null,
      freeOverMinor: null,
      etaMinDays: null,
      etaMaxDays: null,
    });

    const db = app.get<Database>(DATABASE);
    const [major] = await db
      .select({ id: shippingZones.id })
      .from(shippingZones)
      .where(eq(shippingZones.name, 'Major cities'));
    await db
      .update(shippingRates)
      .set({ isActive: true, freeOverMinor: 3_000_00 })
      .where(eq(shippingRates.zoneId, major!.id));
    const after = (await store(`/v1/store/shipping/estimate?city=${lahore.id}`).expect(200))
      .body as StoreDeliveryEstimate;
    expect(after).toMatchObject({
      available: true,
      feeMinor: 200_00,
      freeOverMinor: 3_000_00,
      etaMinDays: 2,
      etaMaxDays: 4,
    });

    await store('/v1/store/shipping/estimate?city=01a1ff64-a726-76f4-bfff-dd1dcbcd0c05').expect(
      404,
    );
    await store('/v1/store/shipping/estimate?city=lahore').expect(400);
  });

  it('lists live pages for the sitemap', async () => {
    const sitemap = (await store('/v1/store/sitemap').expect(200)).body as StoreSitemap;
    const slugs = sitemap.products.map((product) => product.slug);
    expect(slugs).toContain('bunny-soft-toy');
    expect(slugs).not.toContain('draft-rattle');
    expect(slugs).not.toContain('woven-storage-basket'); // archived above
    const paths = sitemap.categories.map((category) => category.path);
    expect(paths).toContain('mini-world/toys-and-games');
    // Baby Care was hidden above, so neither it nor anything under it is listed.
    expect(paths.some((path) => path.startsWith('mini-world/baby-care'))).toBe(false);
    expect(sitemap.collections.map((collection) => collection.slug)).toContain('under-rs-999');
  });
});
