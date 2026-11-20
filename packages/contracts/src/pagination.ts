import { z } from 'zod';

export const PAGE_SIZE_MAX = 100;

/** `?page=2&pageSize=25` — validated, defaulted and capped on the server. */
export function pageQuerySchema(defaultPageSize: number) {
  return z.object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(PAGE_SIZE_MAX).default(defaultPageSize),
  });
}

export const storefrontPageQuerySchema = pageQuerySchema(24);
export const adminPageQuerySchema = pageQuerySchema(25);

export type PageQuery = z.infer<typeof adminPageQuerySchema>;

export const pageMetaSchema = z.object({
  page: z.number().int(),
  pageSize: z.number().int(),
  total: z.number().int(),
  totalPages: z.number().int(),
});

export type PageMeta = z.infer<typeof pageMetaSchema>;

export function paginatedSchema<T extends z.ZodType>(item: T) {
  return z.object({ data: z.array(item), meta: pageMetaSchema });
}

export function pageMeta(page: number, pageSize: number, total: number): PageMeta {
  return { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

export const cursorMetaSchema = z.object({ nextCursor: z.string().nullable() });

export function cursorPaginatedSchema<T extends z.ZodType>(item: T) {
  return z.object({ data: z.array(item), meta: cursorMetaSchema });
}

/** `sort=-placedAt,orderNumber` → [{ field: 'placedAt', direction: 'desc' }, …] against an allowlist. */
export function sortSchema<const F extends readonly [string, ...string[]]>(
  fields: F,
  fallback: string,
) {
  return z
    .string()
    .default(fallback)
    .transform((value, ctx) => {
      const parts = value
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean);
      const result: Array<{ field: F[number]; direction: 'asc' | 'desc' }> = [];
      for (const part of parts) {
        const direction = part.startsWith('-') ? 'desc' : 'asc';
        const field = part.replace(/^[-+]/, '');
        if (!(fields as readonly string[]).includes(field)) {
          ctx.addIssue({ code: 'custom', message: `Cannot sort by "${field}"` });
          return z.NEVER;
        }
        result.push({ field: field as F[number], direction });
      }
      return result;
    });
}
