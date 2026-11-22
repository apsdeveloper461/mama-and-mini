import { z } from 'zod';
import { AGE_GROUPS, AUDIENCES, type AgeGroup } from './enums';
import { pageMetaSchema } from './pagination';
import { storeProductCardSchema } from './store';

/** Listings, search and landing pages (docs/PLAN.md §4.1, §5.4 "Listing pages", §9.2 Catalog). */

export const STORE_PAGE_SIZE = 24;
export const STORE_PAGE_SIZE_MAX = 48;

export const STORE_SORTS = [
  'featured',
  'bestselling',
  'newest',
  'price_asc',
  'price_desc',
  'relevance',
] as const;
export type StoreSort = (typeof STORE_SORTS)[number];

export const STORE_SORT_LABELS: Record<StoreSort, string> = {
  featured: 'Featured',
  bestselling: 'Bestselling',
  newest: 'Newest',
  price_asc: 'Price: low to high',
  price_desc: 'Price: high to low',
  relevance: 'Best match',
};

/** Price presets in whole rupees, inclusive; `max: null` means "and above". */
export const PRICE_RANGES = [
  { id: '0-999', label: 'Under Rs 999', min: 0, max: 999 },
  { id: '1000-2499', label: 'Rs 1,000 – 2,499', min: 1000, max: 2499 },
  { id: '2500-4999', label: 'Rs 2,500 – 4,999', min: 2500, max: 4999 },
  { id: '5000-', label: 'Rs 5,000 and above', min: 5000, max: null },
] as const satisfies ReadonlyArray<{ id: string; label: string; min: number; max: number | null }>;
export type PriceRangeId = (typeof PRICE_RANGES)[number]['id'];

/** Age groups by their URL slug (`little-kids`) or API value (`little_kids`). */
export function ageGroupFromSlug(slug: string): AgeGroup | null {
  const value = slug.replace(/-/g, '_');
  return (AGE_GROUPS as readonly string[]).includes(value) ? (value as AgeGroup) : null;
}

export const storeCategoryPathSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(250)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*){0,2}$/, 'Not a category path');
const slug = z
  .string()
  .trim()
  .toLowerCase()
  .max(80)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Not a valid web address');
const flag = z.enum(['true', 'false']).transform((value) => value === 'true');
const rupees = z.coerce.number().int().min(0).max(10_000_000);

/** `?category=mini-world&age=toddler,newborn&priceMax=999&inStock=true&sort=price_asc&page=2` */
export const storeProductQuerySchema = z
  .object({
    category: storeCategoryPathSchema.optional(),
    collection: slug.optional(),
    q: z.string().trim().min(1).max(100).optional(),
    age: z
      .string()
      .max(100)
      .transform((value) => [...new Set(value.split(',').filter(Boolean))])
      .pipe(z.array(z.enum(AGE_GROUPS)).max(AGE_GROUPS.length))
      .optional(),
    priceMin: rupees.optional(),
    priceMax: rupees.optional(),
    inStock: flag.optional(),
    onSale: flag.optional(),
    sort: z.enum(STORE_SORTS).optional(),
    page: z.coerce.number().int().min(1).max(500).default(1),
    pageSize: z.coerce.number().int().min(1).max(STORE_PAGE_SIZE_MAX).default(STORE_PAGE_SIZE),
  })
  .refine((query) => query.priceMax === undefined || (query.priceMin ?? 0) <= query.priceMax, {
    path: ['priceMax'],
    message: 'The highest price must be above the lowest',
  });
export type StoreProductQuery = z.input<typeof storeProductQuerySchema>;
export type StoreProductFilters = z.output<typeof storeProductQuerySchema>;

const facetCategorySchema = z.object({ name: z.string(), path: z.string(), count: z.number() });

export const storeProductListSchema = z.object({
  data: z.array(storeProductCardSchema),
  meta: pageMetaSchema,
  /** The order used, and the page's own default (Best match for search, Newest for New Arrivals…). */
  sort: z.object({ applied: z.enum(STORE_SORTS), default: z.enum(STORE_SORTS) }),
  /** Counts for each filter option, given every *other* filter that is applied. */
  facets: z.object({
    /** Subcategories of the current category, or top-level categories elsewhere. */
    categories: z.array(facetCategorySchema),
    ageGroups: z.array(z.object({ value: z.enum(AGE_GROUPS), count: z.number() })),
    priceRanges: z.array(z.object({ id: z.string(), count: z.number() })),
    inStock: z.number(),
    onSale: z.number(),
  }),
});
export type StoreProductList = z.infer<typeof storeProductListSchema>;

const crumbSchema = z.object({ name: z.string(), path: z.string() });

export const storeCategorySchema = z.object({
  name: z.string(),
  slug: z.string(),
  path: z.string(),
  audience: z.enum(AUDIENCES).nullable(),
  description: z.string().nullable(),
  seoTitle: z.string().nullable(),
  seoDescription: z.string().nullable(),
  /** Ancestors, top level first (not including this category). */
  ancestors: z.array(crumbSchema),
  children: z.array(crumbSchema),
});
export type StoreCategory = z.infer<typeof storeCategorySchema>;

export const storeCollectionSchema = z.object({
  slug: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  seoTitle: z.string().nullable(),
  seoDescription: z.string().nullable(),
});
export type StoreCollection = z.infer<typeof storeCollectionSchema>;

export const storeSuggestQuerySchema = z.object({ q: z.string().trim().min(2).max(100) });

export const storeSuggestionsSchema = z.object({
  products: z.array(
    z.object({
      slug: z.string(),
      title: z.string(),
      priceMinor: z.number().int(),
      imageUrl: z.string().nullable(),
    }),
  ),
  categories: z.array(crumbSchema),
});
export type StoreSuggestions = z.infer<typeof storeSuggestionsSchema>;

/** Where an old storefront address moved to (renamed products and categories keep their links). */
export const storeRedirectQuerySchema = z.object({
  path: z
    .string()
    .max(300)
    .regex(/^\/(c|p|collections)\/[a-z0-9/-]+$/, 'Not a storefront path'),
});
export const storeRedirectSchema = z.object({ to: z.string() });
