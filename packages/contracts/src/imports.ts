import { z } from 'zod';
import { paginatedSchema, pageQuerySchema } from './pagination';

/** Product import from a supplier (HHC) CSV export (docs/PLAN.md §3.6, §5.5 "HHC CSV import wizard"). */

export const IMPORT_MAX_BYTES = 10 * 1024 * 1024;
export const IMPORT_MAX_ROWS = 5_000;

/** What a column in the file can mean. One row becomes one product with one variant. */
export const IMPORT_FIELDS = [
  'sku',
  'title',
  'category',
  'price',
  'salePrice',
  'stock',
  'description',
  'brand',
  'barcode',
  'weightGrams',
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];

export const REQUIRED_IMPORT_FIELDS: readonly ImportField[] = ['sku', 'title', 'category', 'price'];

export const IMPORT_FIELD_LABELS: Record<ImportField, string> = {
  sku: 'SKU',
  title: 'Product name',
  category: 'Category',
  price: 'Price (Rs)',
  salePrice: 'Sale price (Rs)',
  stock: 'Stock',
  description: 'Description',
  brand: 'Brand',
  barcode: 'Barcode',
  weightGrams: 'Weight (g)',
};

export const IMPORT_STATUSES = [
  'uploaded',
  'validating',
  'validated',
  'committing',
  'completed',
  'failed',
] as const;
export type ImportStatus = (typeof IMPORT_STATUSES)[number];

export const IMPORT_OUTCOMES = ['create', 'update', 'skip', 'error'] as const;
export type ImportOutcome = (typeof IMPORT_OUTCOMES)[number];

export const importUploadRequestSchema = z
  .object({
    size: z
      .number()
      .int()
      .positive('The file is empty')
      .max(IMPORT_MAX_BYTES, 'Import files can be up to 10 MB'),
  })
  .strict();
export type ImportUploadRequest = z.infer<typeof importUploadRequestSchema>;

export const importCreateSchema = z
  .object({
    uploadToken: z.string().min(20).max(1_000),
    fileName: z.string().trim().min(1).max(200),
  })
  .strict();
export type ImportCreate = z.infer<typeof importCreateSchema>;

/** Which file column holds each field (by header text). */
export const importColumnMappingSchema = z
  .object({
    columns: z.partialRecord(z.enum(IMPORT_FIELDS), z.string().trim().min(1).max(200)),
  })
  .strict();
export type ImportColumnMapping = z.infer<typeof importColumnMappingSchema>;

/** Saved supplier category → store category choices, reused on every import. */
export const importCategoryMappingsSchema = z
  .object({
    mappings: z
      .array(
        z.object({
          sourceCategory: z.string().trim().min(1).max(200),
          /** null forgets the mapping. */
          categoryId: z.uuid().nullable(),
        }),
      )
      .max(500),
  })
  .strict();
export type ImportCategoryMappings = z.infer<typeof importCategoryMappingsSchema>;

export const importJobSchema = z.object({
  id: z.uuid(),
  status: z.enum(IMPORT_STATUSES),
  fileName: z.string(),
  headers: z.array(z.string()),
  /** The first rows as they appear in the file, for checking the column choices. */
  sampleRows: z.array(z.record(z.string(), z.string())),
  columns: z.partialRecord(z.enum(IMPORT_FIELDS), z.string()),
  sourceCategories: z.array(
    z.object({
      name: z.string(),
      rows: z.number().int(),
      categoryId: z.uuid().nullable(),
    }),
  ),
  totals: z.object({
    rows: z.number().int(),
    create: z.number().int(),
    update: z.number().int(),
    skip: z.number().int(),
    error: z.number().int(),
    /** Rows already written by the commit step. */
    processed: z.number().int(),
  }),
  createdCount: z.number().int(),
  updatedCount: z.number().int(),
  createdAt: z.iso.datetime(),
  finishedAt: z.iso.datetime().nullable(),
});
export type ImportJob = z.infer<typeof importJobSchema>;

export const importJobSummarySchema = importJobSchema.pick({
  id: true,
  status: true,
  fileName: true,
  createdCount: true,
  updatedCount: true,
  createdAt: true,
  finishedAt: true,
});
export const importJobListSchema = z.object({ data: z.array(importJobSummarySchema) });
export type ImportJobList = z.infer<typeof importJobListSchema>;

export const importRowSchema = z.object({
  rowNumber: z.number().int(),
  outcome: z.enum(IMPORT_OUTCOMES).nullable(),
  messages: z.array(z.string()),
  sku: z.string(),
  title: z.string(),
  productId: z.uuid().nullable(),
});
export type ImportRow = z.infer<typeof importRowSchema>;

export const importRowsQuerySchema = pageQuerySchema(50).extend({
  outcome: z.enum(IMPORT_OUTCOMES).optional(),
});
export const importRowListSchema = paginatedSchema(importRowSchema);
export type ImportRowList = z.infer<typeof importRowListSchema>;
