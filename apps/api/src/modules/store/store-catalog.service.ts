import { Inject, Injectable } from '@nestjs/common';
import {
  AGE_GROUPS,
  PRICE_RANGES,
  pageMeta,
  type StoreCategory,
  type StoreCollection,
  type StoreProductCard,
  type StoreProductFilters,
  type StoreProductList,
  type StoreSort,
  type StoreSuggestions,
} from '@mm/contracts';
import { and, asc, desc, eq, exists, gte, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { AppError } from '../../common/errors/app-error';
import { DATABASE, type Database } from '../../database/database.module';
import {
  categories,
  collectionProducts,
  collections,
  productCategories,
  productImages,
  products,
  productVariants,
  slugRedirects,
} from '../../database/schema';
import { effectivePriceSql, saleActiveSql } from '../catalog/pricing';
import {
  toStoreCard,
  toStoreImage,
  type CardImage,
  type CardVariant,
} from '../catalog/store-cards';
import { thumbnailUrl } from '../media/renditions';
import { MEDIA_BUCKET, OBJECT_STORAGE, type ObjectStorage } from '../media/storage';

type CollectionRow = typeof collections.$inferSelect;
type Summary = ReturnType<typeof variantSummary>;
type FilterName = 'age' | 'price' | 'inStock' | 'onSale';
export type ListOptions = { facets?: boolean };

const SUGGESTED_PRODUCTS = 5;
const SUGGESTED_CATEGORIES = 3;
/** How closely a typed word must resemble a title word to count as a (misspelt) match. */
const FUZZY_MATCH = 0.45;

/** Per product, over its active variants: lowest current price, any stock, any live sale. */
function variantSummary(db: Database) {
  return db
    .select({
      productId: productVariants.productId,
      price: sql<number>`min(${effectivePriceSql})`.as('price'),
      inStock: sql<boolean>`bool_or(${productVariants.stockOnHand} > 0)`.as('in_stock'),
      onSale: sql<boolean>`bool_or(${saleActiveSql})`.as('on_sale'),
    })
    .from(productVariants)
    .where(eq(productVariants.isActive, true))
    .groupBy(productVariants.productId)
    .as('summary');
}

/** Price bounds in whole rupees, inclusive, as paisa conditions. */
function priceBetween(price: SQL | SQL.Aliased, min?: number | null, max?: number | null) {
  return and(
    min ? sql`${price} >= ${min * 100}` : undefined,
    max !== undefined && max !== null ? sql`${price} <= ${max * 100}` : undefined,
  );
}

/**
 * Search terms as a prefix query ("wood ratt" finds "Wooden rattle"). Only letters and digits reach
 * the query syntax; the text itself is always a bound parameter.
 */
function searchTerms(q: string) {
  const words = (q.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 8);
  const prefix = words.length > 0 ? words.map((word) => `${word}:*`).join(' & ') : null;
  const tsquery = prefix ? sql`to_tsquery('simple', ${prefix})` : null;
  return { tsquery };
}

/**
 * Public catalog reads for listings, landing pages and search (docs/PLAN.md §5.4, §9.2). Every
 * query starts from active products with at least one sellable variant; filters, facets and sorts
 * work on a per-product summary of those variants (current lowest price, stock, sale).
 */
@Injectable()
export class StoreCatalogService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  async list(filters: StoreProductFilters, options: ListOptions = {}): Promise<StoreProductList> {
    const collection = filters.collection ? await this.requireCollection(filters.collection) : null;
    if (filters.category) await this.requireCategory(filters.category);

    const summary = variantSummary(this.db);
    const search = filters.q ? this.search(filters.q) : null;
    const scope = and(
      eq(products.status, 'active'),
      filters.category ? this.inCategory(filters.category) : undefined,
      collection ? this.inCollection(collection, summary) : undefined,
      search?.where,
    );
    const applied: Record<FilterName, SQL | undefined> = {
      age: filters.age?.length ? this.forAges(filters.age) : undefined,
      price: priceBetween(summary.price, filters.priceMin, filters.priceMax),
      inStock: filters.inStock ? sql`${summary.inStock}` : undefined,
      onSale: filters.onSale ? sql`${summary.onSale}` : undefined,
    };
    const allBut = (skip?: FilterName): SQL =>
      and(
        ...(Object.entries(applied) as Array<[FilterName, SQL | undefined]>)
          .filter(([name]) => name !== skip)
          .map(([, condition]) => condition),
      ) ?? sql`true`;
    const counted = (condition: SQL) => sql<number>`(count(*) FILTER (WHERE ${condition}))::int`;

    const facetFields: Record<string, SQL<number>> = { total: counted(allBut()) };
    if (options.facets !== false) {
      facetFields.inStock = counted(sql`${allBut('inStock')} AND ${summary.inStock}`);
      facetFields.onSale = counted(sql`${allBut('onSale')} AND ${summary.onSale}`);
      for (const age of AGE_GROUPS) {
        facetFields[`age:${age}`] = counted(sql`${allBut('age')} AND ${this.forAges([age])}`);
      }
      for (const range of PRICE_RANGES) {
        facetFields[`price:${range.id}`] = counted(
          sql`${allBut('price')} AND ${priceBetween(summary.price, range.min, range.max) ?? sql`true`}`,
        );
      }
    }

    const defaultSort = this.defaultSort(filters, collection);
    const sort = filters.sort ?? defaultSort;
    const [[counts], page, categoryFacets] = await Promise.all([
      this.db
        .select(facetFields)
        .from(products)
        .innerJoin(summary, eq(summary.productId, products.id))
        .where(scope),
      this.db
        .select({ id: products.id })
        .from(products)
        .innerJoin(summary, eq(summary.productId, products.id))
        .where(and(scope, allBut()))
        .orderBy(...this.order(sort, summary, search?.rank))
        .limit(filters.pageSize)
        .offset((filters.page - 1) * filters.pageSize),
      options.facets === false
        ? Promise.resolve([])
        : this.categoryFacets(filters.category ?? null, summary, and(scope, allBut())),
    ]);

    const total = counts?.total ?? 0;
    const cards = await this.cards(page.map((row) => row.id));
    return {
      data: page.flatMap((row) => cards.get(row.id) ?? []),
      meta: pageMeta(filters.page, filters.pageSize, total),
      sort: { applied: sort, default: defaultSort },
      facets: {
        categories: categoryFacets,
        ageGroups: AGE_GROUPS.map((value) => ({ value, count: counts?.[`age:${value}`] ?? 0 })),
        priceRanges: PRICE_RANGES.map((range) => ({
          id: range.id,
          count: counts?.[`price:${range.id}`] ?? 0,
        })),
        inStock: counts?.inStock ?? 0,
        onSale: counts?.onSale ?? 0,
      },
    };
  }

  /** A visible category with its trail and visible children; hidden anywhere above means 404. */
  async category(path: string): Promise<StoreCategory> {
    const segments = path.split('/');
    const trail = segments.map((_, index) => segments.slice(0, index + 1).join('/'));
    const rows = await this.db
      .select()
      .from(categories)
      .where(and(inArray(categories.path, trail), eq(categories.isVisible, true)));
    const byPath = new Map(rows.map((row) => [row.path, row]));
    const current = byPath.get(path);
    if (!current || trail.some((step) => !byPath.has(step))) {
      throw AppError.notFound('Category not found.');
    }
    const children = await this.db
      .select({ name: categories.name, path: categories.path })
      .from(categories)
      .where(and(eq(categories.parentId, current.id), eq(categories.isVisible, true)))
      .orderBy(asc(categories.sortOrder), asc(categories.name));
    return {
      name: current.name,
      slug: current.slug,
      path: current.path,
      audience: current.audience,
      description: current.description,
      seoTitle: current.seoTitle,
      seoDescription: current.seoDescription,
      ancestors: trail.slice(0, -1).map((step) => ({ name: byPath.get(step)!.name, path: step })),
      children,
    };
  }

  async collection(slug: string): Promise<StoreCollection> {
    const row = await this.requireCollection(slug);
    return {
      slug: row.slug,
      title: row.title,
      description: row.description,
      seoTitle: row.seoTitle,
      seoDescription: row.seoDescription,
    };
  }

  /** Type-ahead for the header search: a few products and categories. */
  async suggest(q: string): Promise<StoreSuggestions> {
    const summary = variantSummary(this.db);
    const search = this.search(q);
    const [productRows, categoryRows] = await Promise.all([
      this.db
        .select({
          id: products.id,
          slug: products.slug,
          title: products.title,
          priceMinor: summary.price,
        })
        .from(products)
        .innerJoin(summary, eq(summary.productId, products.id))
        .where(and(eq(products.status, 'active'), search.where))
        .orderBy(desc(search.rank), desc(summary.inStock), asc(products.id))
        .limit(SUGGESTED_PRODUCTS),
      this.db
        .select({ name: categories.name, path: categories.path })
        .from(categories)
        .where(
          and(
            eq(categories.isVisible, true),
            or(
              sql`${categories.name} ILIKE ${`%${q.replace(/[\\%_]/g, '\\$&')}%`}`,
              sql`word_similarity(${q}, ${categories.name}) >= ${FUZZY_MATCH}`,
            ),
          ),
        )
        .orderBy(asc(categories.depth), asc(categories.name))
        .limit(SUGGESTED_CATEGORIES),
    ]);
    const thumbnails = await this.thumbnails(productRows.map((row) => row.id));
    return {
      products: productRows.map(({ id, ...row }) => ({
        ...row,
        imageUrl: thumbnails.get(id) ?? null,
      })),
      categories: categoryRows,
    };
  }

  /** Where an old address now lives, following renames of renames. */
  async redirect(path: string): Promise<{ to: string }> {
    let current = path;
    for (let hop = 0; hop < 5; hop++) {
      const [row] = await this.db
        .select({ to: slugRedirects.toPath })
        .from(slugRedirects)
        .where(eq(slugRedirects.fromPath, current))
        .limit(1);
      if (!row) break;
      current = row.to;
    }
    if (current === path) throw AppError.notFound('No redirect for that address.');
    return { to: current };
  }

  /** Cards for these products, built from their sellable variants and main photo. */
  async cards(productIds: string[]): Promise<Map<string, StoreProductCard>> {
    const ids = [...new Set(productIds)];
    if (ids.length === 0) return new Map();
    const [productRows, variantRows, imageRows] = await Promise.all([
      this.db
        .select({
          id: products.id,
          slug: products.slug,
          title: products.title,
          isPopular: products.isPopular,
          publishedAt: products.publishedAt,
        })
        .from(products)
        .where(and(inArray(products.id, ids), eq(products.status, 'active'))),
      this.db
        .select({
          productId: productVariants.productId,
          priceMinor: productVariants.priceMinor,
          salePriceMinor: productVariants.salePriceMinor,
          saleStartsAt: productVariants.saleStartsAt,
          saleEndsAt: productVariants.saleEndsAt,
          stockOnHand: productVariants.stockOnHand,
        })
        .from(productVariants)
        .where(and(inArray(productVariants.productId, ids), eq(productVariants.isActive, true))),
      this.mainImages(ids),
    ]);

    const variants = new Map<string, CardVariant[]>();
    for (const { productId, ...variant } of variantRows) {
      variants.set(productId, [...(variants.get(productId) ?? []), variant]);
    }
    const images = new Map<string, CardImage>(imageRows.map((row) => [row.productId, row]));
    const publicUrl = (key: string) => this.storage.publicUrl(MEDIA_BUCKET, key);
    const now = new Date();

    const cards = new Map<string, StoreProductCard>();
    for (const product of productRows) {
      const image = images.get(product.id);
      const card = toStoreCard(
        product,
        variants.get(product.id) ?? [],
        image ? toStoreImage(image, publicUrl) : null,
        now,
      );
      if (card) cards.set(product.id, card);
    }
    return cards;
  }

  // ── internals ────────────────────────────────────────────────────────────

  /** In the category or anywhere below it (primary or additional placement). */
  private inCategory(path: string): SQL {
    return exists(
      this.db
        .select({ one: sql`1` })
        .from(productCategories)
        .innerJoin(categories, eq(categories.id, productCategories.categoryId))
        .where(
          and(
            eq(productCategories.productId, products.id),
            or(eq(categories.path, path), sql`${categories.path} LIKE ${`${path}/%`}`),
          ),
        ),
    );
  }

  private inCollection(collection: CollectionRow, summary: Summary) {
    const rule = collection.rule;
    if (collection.kind === 'manual' || !rule) {
      return exists(
        this.db
          .select({ one: sql`1` })
          .from(collectionProducts)
          .where(
            and(
              eq(collectionProducts.collectionId, collection.id),
              eq(collectionProducts.productId, products.id),
            ),
          ),
      );
    }
    switch (rule.type) {
      case 'max_price':
        return sql`${summary.price} <= ${rule.maxPriceMinor}`;
      case 'new_arrivals':
        return gte(products.publishedAt, sql`now() - make_interval(days => ${rule.days})`);
      case 'bestsellers':
        // Until there are orders to count, bestsellers are the team's own Popular picks.
        return eq(products.isPopular, true);
      case 'on_sale':
        return sql`${summary.onSale}`;
    }
  }

  private forAges(ages: readonly string[]): SQL {
    const values = sql.join(
      ages.map((age) => sql`${age}`),
      sql`, `,
    );
    return sql`${products.ageGroups} && ARRAY[${values}]::age_group[]`;
  }

  /** Title, brand and short description by word prefix, category names, and close misspellings. */
  private search(q: string): { where: SQL; rank: SQL } {
    const { tsquery } = searchTerms(q);
    const fuzzy = sql`word_similarity(${q}, ${products.title})`;
    const where = or(
      tsquery ? sql`${products.searchVector} @@ ${tsquery}` : undefined,
      sql`${fuzzy} >= ${FUZZY_MATCH}`,
      tsquery
        ? exists(
            this.db
              .select({ one: sql`1` })
              .from(productCategories)
              .innerJoin(categories, eq(categories.id, productCategories.categoryId))
              .where(
                and(
                  eq(productCategories.productId, products.id),
                  sql`to_tsvector('simple', ${categories.name}) @@ ${tsquery}`,
                ),
              ),
          )
        : undefined,
    )!;
    const rank = tsquery
      ? sql`(ts_rank(${products.searchVector}, ${tsquery}) * 2 + ${fuzzy})`
      : fuzzy;
    return { where, rank };
  }

  private defaultSort(filters: StoreProductFilters, collection: CollectionRow | null): StoreSort {
    if (filters.q) return 'relevance';
    if (collection?.rule?.type === 'new_arrivals') return 'newest';
    if (collection?.rule?.type === 'bestsellers') return 'bestselling';
    return 'featured';
  }

  /** In-stock products first whatever the sort, then the chosen order, then a stable tiebreak. */
  private order(sort: StoreSort, summary: Summary, rank: SQL | undefined): SQL[] {
    const newest = sql`${products.publishedAt} DESC NULLS LAST`;
    const featured = [desc(products.isFeatured), desc(products.isPopular), newest];
    const byChoice: Record<StoreSort, SQL[]> = {
      featured,
      bestselling: [desc(products.isPopular), desc(products.isFeatured), newest],
      newest: [newest],
      price_asc: [asc(summary.price)],
      price_desc: [desc(summary.price)],
      relevance: rank ? [desc(rank), ...featured] : featured,
    };
    return [desc(summary.inStock), ...byChoice[sort], asc(products.id)];
  }

  /** Product counts per subcategory (or per top-level category outside a category page). */
  private async categoryFacets(path: string | null, summary: Summary, matching: SQL | undefined) {
    const parent = path
      ? (
          await this.db
            .select({ id: categories.id })
            .from(categories)
            .where(eq(categories.path, path))
            .limit(1)
        )[0]
      : null;
    const options = await this.db
      .select({ name: categories.name, path: categories.path })
      .from(categories)
      .where(
        and(
          eq(categories.isVisible, true),
          parent ? eq(categories.parentId, parent.id) : isNull(categories.parentId),
        ),
      )
      .orderBy(asc(categories.sortOrder), asc(categories.name));
    if (options.length === 0) return [];

    const member = alias(categories, 'member');
    const counts = await this.db
      .select({ path: categories.path, count: sql<number>`count(DISTINCT ${products.id})::int` })
      .from(categories)
      .innerJoin(
        member,
        or(eq(member.path, categories.path), sql`${member.path} LIKE ${categories.path} || '/%'`)!,
      )
      .innerJoin(productCategories, eq(productCategories.categoryId, member.id))
      .innerJoin(products, eq(products.id, productCategories.productId))
      .innerJoin(summary, eq(summary.productId, products.id))
      .where(
        and(
          inArray(
            categories.path,
            options.map((option) => option.path),
          ),
          matching,
        ),
      )
      .groupBy(categories.path);
    const byPath = new Map(counts.map((row) => [row.path, row.count]));
    return options.map((option) => ({ ...option, count: byPath.get(option.path) ?? 0 }));
  }

  private async requireCategory(path: string): Promise<void> {
    await this.category(path);
  }

  private async requireCollection(slug: string): Promise<CollectionRow> {
    const [row] = await this.db
      .select()
      .from(collections)
      .where(and(eq(collections.slug, slug), eq(collections.isVisible, true)))
      .limit(1);
    if (!row) throw AppError.notFound('Collection not found.');
    return row;
  }

  private mainImages(productIds: string[]) {
    return this.db
      .selectDistinctOn([productImages.productId], {
        productId: productImages.productId,
        altText: productImages.altText,
        width: productImages.width,
        height: productImages.height,
        renditions: productImages.renditions,
      })
      .from(productImages)
      .where(inArray(productImages.productId, productIds))
      .orderBy(productImages.productId, asc(productImages.position));
  }

  private async thumbnails(productIds: string[]): Promise<Map<string, string>> {
    if (productIds.length === 0) return new Map();
    const rows = await this.mainImages(productIds);
    const urls = new Map<string, string>();
    for (const row of rows) {
      const url = thumbnailUrl(this.storage, row.renditions);
      if (url) urls.set(row.productId, url);
    }
    return urls;
  }
}
