import { z } from 'zod';
import { AGE_GROUPS, AUDIENCES, PRODUCT_STATUSES } from './enums';
import { adminPageQuerySchema, paginatedSchema, sortSchema } from './pagination';

/** Admin catalog contracts (docs/PLAN.md §5.5, §8.1, §9.2). Money is integer paisa (`*Minor`). */

export const CATEGORY_MAX_DEPTH = 3;
export const PRODUCT_OPTIONS_MAX = 3;
export const PRODUCT_VARIANTS_MAX = 100;

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, 'Enter a web address')
  .max(80, 'Use at most 80 characters')
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and single dashes');

const optionalText = (max: number, message = `Use at most ${max} characters`) =>
  z
    .string()
    .trim()
    .max(max, message)
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .optional();

/** Whole paisa, positive; the admin UI enters rupees and multiplies by 100. */
export const moneyMinorSchema = z
  .number()
  .int()
  .positive('Enter an amount above zero')
  // Columns are 32-bit integers: Rs 20 million is far above any product, well inside the limit.
  .max(2_000_000_000, 'That amount is too large');

// ── Categories ─────────────────────────────────────────────────────────────

export const adminCategorySchema = z.object({
  id: z.uuid(),
  parentId: z.uuid().nullable(),
  name: z.string(),
  slug: z.string(),
  path: z.string(),
  depth: z.number().int(),
  audience: z.enum(AUDIENCES).nullable(),
  description: z.string().nullable(),
  isVisible: z.boolean(),
  sortOrder: z.number().int(),
  seoTitle: z.string().nullable(),
  seoDescription: z.string().nullable(),
  /** Products whose primary or additional category this is. */
  productCount: z.number().int(),
});
export type AdminCategory = z.infer<typeof adminCategorySchema>;

/** Depth-first order (parents before children, siblings by sortOrder) — render as a tree directly. */
export const adminCategoryListSchema = z.object({ data: z.array(adminCategorySchema) });
export type AdminCategoryList = z.infer<typeof adminCategoryListSchema>;

const categoryFields = {
  name: z.string().trim().min(2, 'Enter a name').max(60, 'Use at most 60 characters'),
  /** Derived from the name when left out. */
  slug: slugSchema.optional(),
  audience: z.enum(AUDIENCES).nullable().optional(),
  description: optionalText(500),
  isVisible: z.boolean().optional(),
  seoTitle: optionalText(70),
  seoDescription: optionalText(160),
};

export const categoryCreateSchema = z
  .object({ parentId: z.uuid().nullable(), ...categoryFields })
  .strict();
export type CategoryCreate = z.input<typeof categoryCreateSchema>;

export const categoryUpdateSchema = z.object(categoryFields).partial().strict();
export type CategoryUpdate = z.input<typeof categoryUpdateSchema>;

export const categoryMoveSchema = z
  .object({
    parentId: z.uuid().nullable(),
    /** Zero-based position among the new siblings. */
    position: z.number().int().min(0).max(1_000),
  })
  .strict();
export type CategoryMove = z.infer<typeof categoryMoveSchema>;

// ── Products ───────────────────────────────────────────────────────────────

export const productOptionSchema = z
  .object({
    name: z.string().trim().min(1, 'Name the option').max(30, 'Use at most 30 characters'),
    values: z
      .array(z.string().trim().min(1).max(40))
      .min(1, 'Add at least one value')
      .max(30, 'Use at most 30 values')
      .refine((values) => new Set(values.map((v) => v.toLowerCase())).size === values.length, {
        message: 'Each value can appear only once',
      }),
  })
  .strict();
export type ProductOption = z.infer<typeof productOptionSchema>;

export const variantInputSchema = z
  .object({
    /** Present for variants that already exist. */
    id: z.uuid().optional(),
    sku: z
      .string()
      .trim()
      .toUpperCase()
      .min(2, 'Enter a SKU')
      .max(40, 'Use at most 40 characters')
      .regex(/^[A-Z0-9][A-Z0-9._-]*$/, 'Use letters, numbers, dots, dashes or underscores'),
    optionValues: z.record(z.string(), z.string().max(40)).default({}),
    priceMinor: moneyMinorSchema,
    salePriceMinor: moneyMinorSchema.nullable().optional(),
    saleStartsAt: z.iso.datetime().nullable().optional(),
    saleEndsAt: z.iso.datetime().nullable().optional(),
    /** Opening stock for a new variant; later changes go through inventory adjustments. */
    initialStock: z.number().int().min(0).max(100_000).optional(),
    lowStockThreshold: z.number().int().min(0).max(1_000).default(3),
    weightGrams: z.number().int().min(1).max(100_000).nullable().optional(),
    barcode: optionalText(64),
    isActive: z.boolean().default(true),
  })
  .strict()
  .superRefine((variant, ctx) => {
    if (variant.salePriceMinor != null && variant.salePriceMinor >= variant.priceMinor) {
      ctx.addIssue({
        code: 'custom',
        path: ['salePriceMinor'],
        message: 'The sale price must be lower than the price',
      });
    }
    if (
      variant.saleStartsAt &&
      variant.saleEndsAt &&
      new Date(variant.saleEndsAt) <= new Date(variant.saleStartsAt)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['saleEndsAt'],
        message: 'The sale must end after it starts',
      });
    }
  });
export type VariantInput = z.input<typeof variantInputSchema>;

/**
 * Everything the product editor saves. Options and variants are sent whole: variants with an id are
 * updated, new ones created, and missing ones removed (or turned off when they have stock history).
 */
export const productInputSchema = z
  .object({
    title: z.string().trim().min(3, 'Enter a product name').max(150, 'Use at most 150 characters'),
    slug: slugSchema.optional(),
    brand: optionalText(60),
    shortDescription: optionalText(300),
    /** Plain text: blank lines separate paragraphs, lines starting with "- " become bullets. */
    description: z.string().trim().max(10_000, 'Use at most 10,000 characters').default(''),
    primaryCategoryId: z.uuid('Choose a category'),
    categoryIds: z.array(z.uuid()).max(10).default([]),
    ageGroups: z.array(z.enum(AGE_GROUPS)).default([]),
    tags: z.array(z.string().trim().toLowerCase().min(1).max(30)).max(20).default([]),
    isFeatured: z.boolean().default(false),
    isPopular: z.boolean().default(false),
    isStaffPick: z.boolean().default(false),
    seoTitle: optionalText(70),
    seoDescription: optionalText(160),
    options: z.array(productOptionSchema).max(PRODUCT_OPTIONS_MAX).default([]),
    variants: z
      .array(variantInputSchema)
      .min(1, 'Add at least one variant')
      .max(PRODUCT_VARIANTS_MAX),
  })
  .strict()
  .superRefine((product, ctx) => {
    const optionNames = product.options.map((o) => o.name.toLowerCase());
    if (new Set(optionNames).size !== optionNames.length) {
      ctx.addIssue({ code: 'custom', path: ['options'], message: 'Option names must differ' });
    }
    const skus = new Set<string>();
    const combinations = new Set<string>();
    product.variants.forEach((variant, index) => {
      if (skus.has(variant.sku)) {
        ctx.addIssue({
          code: 'custom',
          path: ['variants', index, 'sku'],
          message: 'Each variant needs its own SKU',
        });
      }
      skus.add(variant.sku);

      const keys = Object.keys(variant.optionValues);
      const fits =
        keys.length === product.options.length &&
        product.options.every((option) =>
          option.values.includes(variant.optionValues[option.name] ?? ''),
        );
      if (!fits) {
        ctx.addIssue({
          code: 'custom',
          path: ['variants', index, 'optionValues'],
          message: 'Pick one value for every option',
        });
        return;
      }
      const combination = product.options.map((o) => variant.optionValues[o.name]).join('\u0000');
      if (combinations.has(combination)) {
        ctx.addIssue({
          code: 'custom',
          path: ['variants', index, 'optionValues'],
          message: 'Two variants have the same options',
        });
      }
      combinations.add(combination);
    });
  });
export type ProductInput = z.input<typeof productInputSchema>;

export const productUpdateSchema = z
  .object({
    /** The version the editor loaded; a newer save by someone else returns 409 STALE_VERSION. */
    expectedVersion: z.number().int().min(1),
    product: productInputSchema,
  })
  .strict();
export type ProductUpdate = z.input<typeof productUpdateSchema>;

export const productStatusChangeSchema = z
  .object({ expectedVersion: z.number().int().min(1) })
  .strict();

// ── Product images ─────────────────────────────────────────────────────────

export const PRODUCT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const PRODUCT_IMAGE_MAX_BYTES = 10 * 1024 * 1024;
export const PRODUCT_IMAGES_MAX = 12;

const altTextSchema = z
  .string()
  .trim()
  .min(3, 'Describe the photo in a few words')
  .max(160, 'Use at most 160 characters');

export const imageUploadRequestSchema = z
  .object({
    contentType: z.enum(PRODUCT_IMAGE_TYPES, { error: 'Use a JPEG, PNG or WebP photo' }),
    size: z.number().int().positive().max(PRODUCT_IMAGE_MAX_BYTES, 'Photos can be up to 10 MB'),
  })
  .strict();
export type ImageUploadRequest = z.infer<typeof imageUploadRequestSchema>;

/** Where the browser sends the file directly, then the token to finish with. */
export const imageUploadTargetSchema = z.object({
  uploadUrl: z.url(),
  method: z.literal('PUT'),
  headers: z.record(z.string(), z.string()),
  uploadToken: z.string(),
  expiresAt: z.iso.datetime(),
});
export type ImageUploadTarget = z.infer<typeof imageUploadTargetSchema>;

export const productImageCreateSchema = z
  .object({ uploadToken: z.string().min(20).max(1_000), altText: altTextSchema })
  .strict();
export type ProductImageCreate = z.infer<typeof productImageCreateSchema>;

export const productImageUpdateSchema = z.object({ altText: altTextSchema }).strict();
export type ProductImageUpdate = z.infer<typeof productImageUpdateSchema>;

export const productImageOrderSchema = z
  .object({ imageIds: z.array(z.uuid()).min(1).max(PRODUCT_IMAGES_MAX) })
  .strict();
export type ProductImageOrder = z.infer<typeof productImageOrderSchema>;

export const productImageSchema = z.object({
  id: z.uuid(),
  altText: z.string(),
  position: z.number().int(),
  width: z.number().int(),
  height: z.number().int(),
  /** Largest rendition, for previews. */
  url: z.url(),
  /** Smallest rendition, for thumbnails. */
  thumbnailUrl: z.url(),
  renditions: z.array(z.object({ width: z.number().int(), url: z.url() })),
});
export type ProductImage = z.infer<typeof productImageSchema>;

export const adminVariantSchema = z.object({
  id: z.uuid(),
  sku: z.string(),
  title: z.string(),
  optionValues: z.record(z.string(), z.string()),
  priceMinor: z.number().int(),
  salePriceMinor: z.number().int().nullable(),
  saleStartsAt: z.iso.datetime().nullable(),
  saleEndsAt: z.iso.datetime().nullable(),
  stockOnHand: z.number().int(),
  lowStockThreshold: z.number().int(),
  weightGrams: z.number().int().nullable(),
  barcode: z.string().nullable(),
  isActive: z.boolean(),
});
export type AdminVariant = z.infer<typeof adminVariantSchema>;

export const adminProductSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  slug: z.string(),
  brand: z.string().nullable(),
  shortDescription: z.string().nullable(),
  description: z.string(),
  status: z.enum(PRODUCT_STATUSES),
  primaryCategoryId: z.uuid().nullable(),
  categoryIds: z.array(z.uuid()),
  ageGroups: z.array(z.enum(AGE_GROUPS)),
  tags: z.array(z.string()),
  isFeatured: z.boolean(),
  isPopular: z.boolean(),
  isStaffPick: z.boolean(),
  seoTitle: z.string().nullable(),
  seoDescription: z.string().nullable(),
  options: z.array(productOptionSchema),
  variants: z.array(adminVariantSchema),
  /** In display order; the first is the main photo. */
  images: z.array(productImageSchema),
  publishedAt: z.iso.datetime().nullable(),
  version: z.number().int(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type AdminProduct = z.infer<typeof adminProductSchema>;

export const ADMIN_PRODUCT_SORTS = ['updatedAt', 'title', 'createdAt'] as const;

export const adminProductListQuerySchema = adminPageQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  status: z.enum(PRODUCT_STATUSES).optional(),
  categoryId: z.uuid().optional(),
  stock: z.enum(['out', 'low']).optional(),
  sort: sortSchema(ADMIN_PRODUCT_SORTS, '-updatedAt'),
});
export type AdminProductListQuery = z.input<typeof adminProductListQuerySchema>;

export const adminProductListItemSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  slug: z.string(),
  status: z.enum(PRODUCT_STATUSES),
  /** Thumbnail of the main photo. */
  imageUrl: z.url().nullable(),
  primaryCategory: z.object({ id: z.uuid(), name: z.string(), path: z.string() }).nullable(),
  variantCount: z.number().int(),
  /** First SKU, for scanning lists. */
  sku: z.string().nullable(),
  priceMinMinor: z.number().int().nullable(),
  priceMaxMinor: z.number().int().nullable(),
  onSale: z.boolean(),
  stockTotal: z.number().int(),
  /** True when any active variant is at or below its low-stock threshold. */
  lowStock: z.boolean(),
  isFeatured: z.boolean(),
  isPopular: z.boolean(),
  isStaffPick: z.boolean(),
  updatedAt: z.iso.datetime(),
});
export type AdminProductListItem = z.infer<typeof adminProductListItemSchema>;

export const adminProductListSchema = paginatedSchema(adminProductListItemSchema);
export type AdminProductList = z.infer<typeof adminProductListSchema>;
