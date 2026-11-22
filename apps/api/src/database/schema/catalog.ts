import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { createdAt, id, money, tstz, updatedAt, version } from './_columns';
import { ageGroupEnum, audienceEnum, productStatusEnum } from './enums';

const tsvector = customType<{ data: string }>({ dataType: () => 'tsvector' });

/** Admin-managed category tree, max depth 3 (PLAN §4.1). `path` is the URL path, e.g. mini-world/toys-and-games. */
export const categories = pgTable(
  'categories',
  {
    id: id(),
    parentId: uuid('parent_id').references((): AnyPgColumn => categories.id, {
      onDelete: 'restrict',
    }),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    path: text('path').notNull().unique(),
    depth: smallint('depth').notNull(),
    audience: audienceEnum('audience'),
    description: text('description'),
    imageKey: text('image_key'),
    sortOrder: integer('sort_order').notNull().default(0),
    isVisible: boolean('is_visible').notNull().default(true),
    seoTitle: text('seo_title'),
    seoDescription: text('seo_description'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('categories_depth_chk', sql`${t.depth} BETWEEN 1 AND 3`),
    check('categories_slug_chk', sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`),
    index('categories_parent_idx').on(t.parentId, t.sortOrder),
  ],
);

export const products = pgTable(
  'products',
  {
    id: id(),
    title: text('title').notNull(),
    slug: text('slug').notNull().unique(),
    brand: text('brand'),
    shortDescription: text('short_description'),
    /** What the editor typed (plain text: paragraphs and "- " bullets). */
    descriptionText: text('description_text').notNull().default(''),
    /** Rendered from descriptionText by the API (every value escaped); the storefront shows this. */
    descriptionHtml: text('description_html'),
    status: productStatusEnum('status').notNull().default('draft'),
    isFeatured: boolean('is_featured').notNull().default(false),
    isPopular: boolean('is_popular').notNull().default(false),
    /** "Mama's Favourite" merchandising flag. */
    isStaffPick: boolean('is_staff_pick').notNull().default(false),
    ageGroups: ageGroupEnum('age_groups')
      .array()
      .notNull()
      .default(sql`'{}'`),
    tags: text('tags')
      .array()
      .notNull()
      .default(sql`'{}'`),
    sizeChart: jsonb('size_chart').$type<{ columns: string[]; rows: string[][] } | null>(),
    seoTitle: text('seo_title'),
    seoDescription: text('seo_description'),
    publishedAt: tstz('published_at'),
    searchVector: tsvector('search_vector').generatedAlwaysAs(
      sql`setweight(to_tsvector('simple', coalesce(title, '')), 'A') || setweight(to_tsvector('simple', coalesce(brand, '') || ' ' || coalesce(short_description, '')), 'B')`,
    ),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('products_slug_chk', sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`),
    index('products_listing_idx')
      .on(t.status, t.publishedAt.desc())
      .where(sql`${t.status} = 'active'`),
    index('products_search_idx').using('gin', t.searchVector),
    index('products_title_trgm_idx').using('gin', sql`${t.title} gin_trgm_ops`),
  ],
);

export const productCategories = pgTable(
  'product_categories',
  {
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'restrict' }),
    isPrimary: boolean('is_primary').notNull().default(false),
  },
  (t) => [
    primaryKey({ columns: [t.productId, t.categoryId] }),
    uniqueIndex('product_categories_one_primary_uq')
      .on(t.productId)
      .where(sql`${t.isPrimary}`),
    index('product_categories_category_idx').on(t.categoryId, t.productId),
  ],
);

export const productOptions = pgTable(
  'product_options',
  {
    id: id(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    position: smallint('position').notNull().default(0),
    values: text('values').array().notNull(),
  },
  (t) => [uniqueIndex('product_options_name_uq').on(t.productId, sql`lower(${t.name})`)],
);

/** Every product has ≥1 variant; price, stock and SKU live here (PLAN §8.1). */
export const productVariants = pgTable(
  'product_variants',
  {
    id: id(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    sku: text('sku').notNull().unique(),
    title: text('title').notNull().default('Default'),
    optionValues: jsonb('option_values').$type<Record<string, string>>().notNull().default({}),
    /** The "actual" price. */
    priceMinor: money('price_minor').notNull(),
    salePriceMinor: money('sale_price_minor'),
    saleStartsAt: tstz('sale_starts_at'),
    saleEndsAt: tstz('sale_ends_at'),
    costPriceMinor: money('cost_price_minor'),
    stockOnHand: integer('stock_on_hand').notNull().default(0),
    lowStockThreshold: integer('low_stock_threshold').notNull().default(3),
    weightGrams: integer('weight_grams'),
    barcode: text('barcode'),
    isActive: boolean('is_active').notNull().default(true),
    position: smallint('position').notNull().default(0),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('variants_price_chk', sql`${t.priceMinor} > 0`),
    check(
      'variants_sale_price_chk',
      sql`${t.salePriceMinor} IS NULL OR (${t.salePriceMinor} > 0 AND ${t.salePriceMinor} < ${t.priceMinor})`,
    ),
    check(
      'variants_sale_window_chk',
      sql`${t.saleStartsAt} IS NULL OR ${t.saleEndsAt} IS NULL OR ${t.saleEndsAt} > ${t.saleStartsAt}`,
    ),
    check('variants_stock_chk', sql`${t.stockOnHand} >= 0`),
    check('variants_low_stock_chk', sql`${t.lowStockThreshold} >= 0`),
    index('variants_product_idx').on(t.productId, t.position),
  ],
);

export type ImageRendition = { width: number; key: string; format: 'webp' | 'avif' };

export const productImages = pgTable(
  'product_images',
  {
    id: id(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    variantId: uuid('variant_id').references(() => productVariants.id, { onDelete: 'set null' }),
    storageKey: text('storage_key').notNull(),
    altText: text('alt_text').notNull(),
    position: smallint('position').notNull().default(0),
    width: integer('width'),
    height: integer('height'),
    renditions: jsonb('renditions').$type<ImageRendition[]>().notNull().default([]),
    createdAt: createdAt(),
  },
  (t) => [index('product_images_product_idx').on(t.productId, t.position)],
);

export type CollectionRule =
  | { type: 'max_price'; maxPriceMinor: number }
  | { type: 'new_arrivals'; days: number }
  | { type: 'bestsellers'; days: number; limit: number }
  | { type: 'on_sale' };

/** Campaign/deal landing pages: manual product lists or simple rules (Under Rs 999, New Arrivals…). */
export const collections = pgTable(
  'collections',
  {
    id: id(),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    description: text('description'),
    kind: text('kind').$type<'manual' | 'rule'>().notNull(),
    rule: jsonb('rule').$type<CollectionRule | null>(),
    heroImageKey: text('hero_image_key'),
    isVisible: boolean('is_visible').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    seoTitle: text('seo_title'),
    seoDescription: text('seo_description'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('collections_kind_chk', sql`${t.kind} IN ('manual', 'rule')`),
    check('collections_rule_chk', sql`(${t.kind} = 'rule') = (${t.rule} IS NOT NULL)`),
  ],
);

export const collectionProducts = pgTable(
  'collection_products',
  {
    collectionId: uuid('collection_id')
      .notNull()
      .references(() => collections.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    position: integer('position').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.collectionId, t.productId] })],
);

/** 301s when a slug changes, so links and search rankings survive renames. */
export const slugRedirects = pgTable('slug_redirects', {
  id: id(),
  entityType: text('entity_type').$type<'product' | 'category' | 'collection'>().notNull(),
  fromPath: text('from_path').notNull().unique(),
  toPath: text('to_path').notNull(),
  createdAt: createdAt(),
});
