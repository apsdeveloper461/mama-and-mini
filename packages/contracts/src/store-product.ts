import { z } from 'zod';
import { AGE_GROUPS, AUDIENCES } from './enums';
import { storeImageSchema, storeProductCardSchema } from './store';

/** The product page and the delivery estimate next to it (docs/PLAN.md §5.4 "Product detail"). */

export const storeVariantSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  optionValues: z.record(z.string(), z.string()),
  /** What the customer pays now. */
  priceMinor: z.number().int(),
  /** The regular price, only while a sale is running. */
  compareAtMinor: z.number().int().nullable(),
  discountPercent: z.number().int().nullable(),
  inStock: z.boolean(),
  /** Units left, only when stock is at or below the low-stock alert: "Only 3 left" is never invented. */
  fewLeft: z.number().int().nullable(),
});
export type StoreVariant = z.infer<typeof storeVariantSchema>;

export const storeProductImageSchema = storeImageSchema.extend({
  /** The variant this photo shows, when it shows one (a colour, say). */
  variantId: z.uuid().nullable(),
});
export type StoreProductImage = z.infer<typeof storeProductImageSchema>;

const crumbSchema = z.object({ name: z.string(), path: z.string() });

export const storeProductDetailSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  title: z.string(),
  brand: z.string().nullable(),
  shortDescription: z.string().nullable(),
  /** Rendered and escaped by the API from plain text: paragraphs, line breaks and bullet lists. */
  descriptionHtml: z.string().nullable(),
  images: z.array(storeProductImageSchema),
  options: z.array(z.object({ name: z.string(), values: z.array(z.string()) })),
  /** Only variants that can be sold; at least one. */
  variants: z.array(storeVariantSchema),
  ageGroups: z.array(z.enum(AGE_GROUPS)),
  /** The primary category, when it is visible in the store. */
  category: crumbSchema.extend({ audience: z.enum(AUDIENCES).nullable() }).nullable(),
  /** Top level first, ending with the primary category. */
  breadcrumb: z.array(crumbSchema),
  isNew: z.boolean(),
  isBestseller: z.boolean(),
  sizeChart: z
    .object({ columns: z.array(z.string()), rows: z.array(z.array(z.string())) })
    .nullable(),
  seoTitle: z.string().nullable(),
  seoDescription: z.string().nullable(),
  related: z.array(storeProductCardSchema),
});
export type StoreProductDetail = z.infer<typeof storeProductDetailSchema>;

// ── Delivery ───────────────────────────────────────────────────────────────

export const storeCitySchema = z.object({ id: z.uuid(), name: z.string(), region: z.string() });
export type StoreCity = z.infer<typeof storeCitySchema>;

export const storeCityListSchema = z.object({ cities: z.array(storeCitySchema) });
export type StoreCityList = z.infer<typeof storeCityListSchema>;

export const storeDeliveryQuerySchema = z.object({ city: z.uuid() });

export const storeDeliveryEstimateSchema = z.object({
  city: z.object({ id: z.uuid(), name: z.string() }),
  /** False until the store has confirmed a delivery rate for this city's area. */
  available: z.boolean(),
  feeMinor: z.number().int().nullable(),
  /** Orders at or above this subtotal deliver free. */
  freeOverMinor: z.number().int().nullable(),
  etaMinDays: z.number().int().nullable(),
  etaMaxDays: z.number().int().nullable(),
});
export type StoreDeliveryEstimate = z.infer<typeof storeDeliveryEstimateSchema>;

// ── Sitemap ────────────────────────────────────────────────────────────────

/** Every page search engines should know about, with when it last changed. */
export const storeSitemapSchema = z.object({
  products: z.array(z.object({ slug: z.string(), updatedAt: z.string() })),
  categories: z.array(z.object({ path: z.string(), updatedAt: z.string() })),
  collections: z.array(z.object({ slug: z.string(), updatedAt: z.string() })),
});
export type StoreSitemap = z.infer<typeof storeSitemapSchema>;
