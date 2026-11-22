import { Inject, Injectable } from '@nestjs/common';
import {
  adminProductListQuerySchema,
  pageMeta,
  productInputSchema,
  type AdminProduct,
  type AdminProductList,
  type ProductStatus,
} from '@mm/contracts';
import { slugify } from '@mm/utils';
import { and, asc, desc, eq, exists, ilike, inArray, ne, or, sql, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import { AppError } from '../../common/errors/app-error';
import type { AppRequest } from '../../common/http/app-request';
import type { AdminPrincipal } from '../../common/security/principal';
import { DATABASE, type Database, type DbOrTx } from '../../database/database.module';
import {
  categories,
  inventoryMovements,
  productCategories,
  productOptions,
  products,
  productVariants,
  slugRedirects,
} from '../../database/schema';
import { AuditService } from '../audit/audit.module';
import { InventoryService, type StockSource } from '../inventory/inventory.module';
import { StorefrontRevalidator } from '../storefront/storefront-revalidator';
import { fieldProblem, uniqueViolation } from './catalog-errors';
import { renderDescription } from './description';
import { saleActiveSql } from './pricing';
import { ProductImagesService } from './product-images.service';

type ProductInput = z.output<typeof productInputSchema>;
type ListQuery = z.output<typeof adminProductListQuerySchema>;
type ProductRow = typeof products.$inferSelect;
type RequestMeta = Pick<AppRequest, 'clientIp' | 'headers' | 'id'>;

const productUrl = (slug: string) => `/p/${slug}`;

const TRANSITIONS: Record<
  'publish' | 'archive' | 'restore',
  { from: ProductStatus[]; to: ProductStatus }
> = {
  publish: { from: ['draft', 'archived'], to: 'active' },
  archive: { from: ['draft', 'active'], to: 'archived' },
  restore: { from: ['archived'], to: 'draft' },
};

/**
 * Products, options and variants for the admin (docs/PLAN.md §5.5, §8). New products start as
 * drafts; stock only enters through the inventory ledger (opening stock here, adjustments later).
 */
@Injectable()
export class ProductsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly inventory: InventoryService,
    private readonly images: ProductImagesService,
    private readonly revalidator: StorefrontRevalidator,
  ) {}

  async list(query: ListQuery): Promise<AdminProductList> {
    const variantStats = this.db
      .select({
        productId: productVariants.productId,
        variantCount: sql<number>`count(*)::int`.as('variant_count'),
        sku: sql<
          string | null
        >`(array_agg(${productVariants.sku} ORDER BY ${productVariants.position}, ${productVariants.createdAt}))[1]`.as(
          'first_sku',
        ),
        priceMin: sql<
          number | null
        >`min(${productVariants.priceMinor}) FILTER (WHERE ${productVariants.isActive})`.as(
          'price_min',
        ),
        priceMax: sql<
          number | null
        >`max(${productVariants.priceMinor}) FILTER (WHERE ${productVariants.isActive})`.as(
          'price_max',
        ),
        onSale:
          sql<boolean>`coalesce(bool_or(${saleActiveSql}) FILTER (WHERE ${productVariants.isActive}), false)`.as(
            'on_sale',
          ),
        stockTotal:
          sql<number>`coalesce(sum(${productVariants.stockOnHand}) FILTER (WHERE ${productVariants.isActive}), 0)::int`.as(
            'stock_total',
          ),
        lowStock:
          sql<boolean>`coalesce(bool_or(${productVariants.stockOnHand} <= ${productVariants.lowStockThreshold}) FILTER (WHERE ${productVariants.isActive}), false)`.as(
            'low_stock',
          ),
      })
      .from(productVariants)
      .groupBy(productVariants.productId)
      .as('variant_stats');

    const conditions: SQL[] = [];
    if (query.status) conditions.push(eq(products.status, query.status));
    if (query.categoryId) {
      conditions.push(
        exists(
          this.db
            .select({ one: sql`1` })
            .from(productCategories)
            .where(
              and(
                eq(productCategories.productId, products.id),
                eq(productCategories.categoryId, query.categoryId),
              ),
            ),
        ),
      );
    }
    if (query.q) {
      const term = query.q.replace(/[%_\\]/g, (ch) => `\\${ch}`);
      conditions.push(
        or(
          ilike(products.title, `%${term}%`),
          exists(
            this.db
              .select({ one: sql`1` })
              .from(productVariants)
              .where(
                and(
                  eq(productVariants.productId, products.id),
                  ilike(productVariants.sku, `${term}%`),
                ),
              ),
          ),
        )!,
      );
    }
    if (query.stock === 'out') conditions.push(sql`coalesce(${variantStats.stockTotal}, 0) = 0`);
    if (query.stock === 'low') conditions.push(sql`coalesce(${variantStats.lowStock}, false)`);
    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const sortColumns = {
      updatedAt: products.updatedAt,
      title: products.title,
      createdAt: products.createdAt,
    };
    const orderBy = query.sort.map(({ field, direction }) =>
      direction === 'desc' ? desc(sortColumns[field]) : asc(sortColumns[field]),
    );

    const [rows, counted] = await Promise.all([
      this.db
        .select({
          product: products,
          stats: {
            variantCount: variantStats.variantCount,
            sku: variantStats.sku,
            priceMin: variantStats.priceMin,
            priceMax: variantStats.priceMax,
            onSale: variantStats.onSale,
            stockTotal: variantStats.stockTotal,
            lowStock: variantStats.lowStock,
          },
          category: { id: categories.id, name: categories.name, path: categories.path },
        })
        .from(products)
        .leftJoin(variantStats, eq(variantStats.productId, products.id))
        .leftJoin(
          productCategories,
          and(eq(productCategories.productId, products.id), eq(productCategories.isPrimary, true)),
        )
        .leftJoin(categories, eq(categories.id, productCategories.categoryId))
        .where(where)
        .orderBy(...orderBy, asc(products.id))
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize),
      this.db
        .select({ total: sql<number>`count(*)::int` })
        .from(products)
        .leftJoin(variantStats, eq(variantStats.productId, products.id))
        .where(where),
    ]);
    const total = counted[0]?.total ?? 0;
    const thumbnails = await this.images.thumbnails(rows.map((row) => row.product.id));

    return {
      data: rows.map(({ product, stats, category }) => ({
        id: product.id,
        title: product.title,
        slug: product.slug,
        status: product.status,
        imageUrl: thumbnails.get(product.id) ?? null,
        primaryCategory: category?.id
          ? { id: category.id, name: category.name!, path: category.path! }
          : null,
        variantCount: stats?.variantCount ?? 0,
        sku: stats?.sku ?? null,
        priceMinMinor: stats?.priceMin ?? null,
        priceMaxMinor: stats?.priceMax ?? null,
        onSale: stats?.onSale ?? false,
        stockTotal: stats?.stockTotal ?? 0,
        lowStock: stats?.lowStock ?? false,
        isFeatured: product.isFeatured,
        isPopular: product.isPopular,
        isStaffPick: product.isStaffPick,
        updatedAt: product.updatedAt.toISOString(),
      })),
      meta: pageMeta(query.page, query.pageSize, total),
    };
  }

  async get(id: string, tx: DbOrTx = this.db): Promise<AdminProduct> {
    const [product] = await tx.select().from(products).where(eq(products.id, id)).limit(1);
    if (!product) throw AppError.notFound('Product not found.');
    const [links, options, variants, images] = await Promise.all([
      tx.select().from(productCategories).where(eq(productCategories.productId, id)),
      tx
        .select()
        .from(productOptions)
        .where(eq(productOptions.productId, id))
        .orderBy(asc(productOptions.position)),
      tx
        .select()
        .from(productVariants)
        .where(eq(productVariants.productId, id))
        .orderBy(asc(productVariants.position), asc(productVariants.createdAt)),
      this.images.list(id, tx),
    ]);
    return {
      id: product.id,
      title: product.title,
      slug: product.slug,
      brand: product.brand,
      shortDescription: product.shortDescription,
      description: product.descriptionText,
      status: product.status,
      primaryCategoryId: links.find((l) => l.isPrimary)?.categoryId ?? null,
      categoryIds: links.filter((l) => !l.isPrimary).map((l) => l.categoryId),
      ageGroups: product.ageGroups,
      tags: product.tags,
      isFeatured: product.isFeatured,
      isPopular: product.isPopular,
      isStaffPick: product.isStaffPick,
      seoTitle: product.seoTitle,
      seoDescription: product.seoDescription,
      options: options.map((o) => ({ name: o.name, values: o.values })),
      variants: variants.map((v) => ({
        id: v.id,
        sku: v.sku,
        title: v.title,
        optionValues: v.optionValues,
        priceMinor: v.priceMinor,
        salePriceMinor: v.salePriceMinor,
        saleStartsAt: v.saleStartsAt?.toISOString() ?? null,
        saleEndsAt: v.saleEndsAt?.toISOString() ?? null,
        stockOnHand: v.stockOnHand,
        lowStockThreshold: v.lowStockThreshold,
        weightGrams: v.weightGrams,
        barcode: v.barcode,
        isActive: v.isActive,
      })),
      images,
      publishedAt: product.publishedAt?.toISOString() ?? null,
      version: product.version,
      createdAt: product.createdAt.toISOString(),
      updatedAt: product.updatedAt.toISOString(),
    };
  }

  /** `stockSource` lets imports record opening stock as "import" with a reference to the file. */
  async create(
    input: ProductInput,
    admin: AdminPrincipal,
    request: RequestMeta,
    stockSource?: StockSource,
  ) {
    return this.write(async (tx) => {
      await this.assertCategories(input, tx);
      await this.assertSkusFree(input, null, tx);
      const slug = await this.resolveSlug(input.slug, input.title, null, tx);
      const [product] = await tx
        .insert(products)
        .values({ ...this.productFields(input), slug, status: 'draft' })
        .returning();
      await this.replaceStructure(tx, product!.id, input);
      await this.saveVariants(tx, product!.id, input, admin, stockSource);
      await this.record(tx, admin, request, 'product.create', product!.id, {
        title: input.title,
        variants: input.variants.length,
      });
      return this.get(product!.id, tx);
    });
  }

  async update(
    id: string,
    expectedVersion: number,
    input: ProductInput,
    admin: AdminPrincipal,
    request: RequestMeta,
  ) {
    let visible: string[] = [];
    const updated = await this.write(async (tx) => {
      const current = await this.lockAtVersion(id, expectedVersion, tx);
      await this.assertCategories(input, tx);
      await this.assertSkusFree(input, id, tx);
      const slug = await this.resolveSlug(input.slug, input.title, current, tx);
      if (current.status === 'active') visible = [current.slug, slug];
      if (slug !== current.slug && current.publishedAt) {
        await this.redirect(tx, productUrl(current.slug), productUrl(slug));
      }
      await tx
        .update(products)
        .set({ ...this.productFields(input), slug, version: current.version + 1 })
        .where(eq(products.id, id));
      await this.replaceStructure(tx, id, input);
      await this.saveVariants(tx, id, input, admin);
      await this.record(tx, admin, request, 'product.update', id, {
        version: current.version + 1,
        ...(slug !== current.slug ? { slug: { from: current.slug, to: slug } } : {}),
      });
      return this.get(id, tx);
    });
    if (visible.length > 0) await this.revalidator.catalogChanged(visible);
    return updated;
  }

  async changeStatus(
    id: string,
    action: keyof typeof TRANSITIONS,
    expectedVersion: number,
    admin: AdminPrincipal,
    request: RequestMeta,
  ) {
    let visible = null as string | null; // set inside the transaction
    const changed = await this.write(async (tx) => {
      const current = await this.lockAtVersion(id, expectedVersion, tx);
      const { from, to } = TRANSITIONS[action];
      // Publishing adds the product to the store; archiving an active one takes it away.
      if (current.status === 'active' || to === 'active') visible = current.slug;
      if (!from.includes(current.status)) {
        throw new AppError('CONFLICT', `A ${current.status} product can't be moved to ${to}.`);
      }
      if (to === 'active') await this.assertPublishable(id, tx);
      await tx
        .update(products)
        .set({
          status: to,
          version: current.version + 1,
          ...(to === 'active' && !current.publishedAt ? { publishedAt: new Date() } : {}),
        })
        .where(eq(products.id, id));
      await this.record(tx, admin, request, `product.${action}`, id, { from: current.status, to });
      return this.get(id, tx);
    });
    if (visible) await this.revalidator.catalogChanged([visible]);
    return changed;
  }

  // ── internals ────────────────────────────────────────────────────────────

  /** Runs a write in a transaction, turning a SKU race into a friendly field error. */
  private async write<T>(work: (tx: DbOrTx) => Promise<T>): Promise<T> {
    try {
      return await this.db.transaction(work);
    } catch (error) {
      const constraint = uniqueViolation(error);
      if (constraint?.includes('sku')) {
        throw fieldProblem(
          'CONFLICT',
          'variants',
          'Another product already uses one of these SKUs.',
        );
      }
      if (constraint?.includes('slug')) {
        throw fieldProblem('CONFLICT', 'slug', 'Another product already uses this web address.');
      }
      throw error;
    }
  }

  private productFields(input: ProductInput) {
    return {
      title: input.title,
      brand: input.brand ?? null,
      shortDescription: input.shortDescription ?? null,
      descriptionText: input.description,
      descriptionHtml: renderDescription(input.description),
      ageGroups: [...new Set(input.ageGroups)],
      tags: [...new Set(input.tags)],
      isFeatured: input.isFeatured,
      isPopular: input.isPopular,
      isStaffPick: input.isStaffPick,
      seoTitle: input.seoTitle ?? null,
      seoDescription: input.seoDescription ?? null,
    };
  }

  private async lockAtVersion(id: string, expected: number, tx: DbOrTx): Promise<ProductRow> {
    const [current] = await tx
      .select()
      .from(products)
      .where(eq(products.id, id))
      .limit(1)
      .for('update');
    if (!current) throw AppError.notFound('Product not found.');
    if (current.version !== expected) {
      throw new AppError(
        'STALE_VERSION',
        'Someone else saved this product while you were editing. Reload to see their changes.',
      );
    }
    return current;
  }

  private async assertCategories(input: ProductInput, tx: DbOrTx) {
    const ids = [...new Set([input.primaryCategoryId, ...input.categoryIds])];
    const found = await tx
      .select({ id: categories.id })
      .from(categories)
      .where(inArray(categories.id, ids));
    if (!found.some((row) => row.id === input.primaryCategoryId)) {
      throw fieldProblem(
        'VALIDATION_FAILED',
        'primaryCategoryId',
        'Choose a category that exists.',
      );
    }
    if (found.length !== ids.length) {
      throw fieldProblem(
        'VALIDATION_FAILED',
        'categoryIds',
        'One of the extra categories no longer exists.',
      );
    }
  }

  private async assertSkusFree(input: ProductInput, productId: string | null, tx: DbOrTx) {
    const skus = input.variants.map((v) => v.sku);
    const taken = await tx
      .select({ sku: productVariants.sku })
      .from(productVariants)
      .where(
        and(
          inArray(productVariants.sku, skus),
          productId ? ne(productVariants.productId, productId) : undefined,
        ),
      );
    if (taken.length > 0) {
      const takenSkus = new Set(taken.map((t) => t.sku));
      const index = input.variants.findIndex((v) => takenSkus.has(v.sku));
      throw fieldProblem(
        'CONFLICT',
        `variants.${index}.sku`,
        `SKU ${input.variants[index]!.sku} is already used by another product.`,
      );
    }
  }

  private async resolveSlug(
    explicit: string | undefined,
    title: string,
    current: ProductRow | null,
    tx: DbOrTx,
  ): Promise<string> {
    const isTaken = async (slug: string) => {
      const [row] = await tx
        .select({ id: products.id })
        .from(products)
        .where(and(eq(products.slug, slug), current ? ne(products.id, current.id) : undefined))
        .limit(1);
      return Boolean(row);
    };
    if (explicit) {
      if (await isTaken(explicit)) {
        throw fieldProblem('CONFLICT', 'slug', 'Another product already uses this web address.');
      }
      return explicit;
    }
    if (current) return current.slug;
    const base = slugify(title).slice(0, 70).replace(/-+$/, '') || 'product';
    for (let n = 1; n < 100; n += 1) {
      const candidate = n === 1 ? base : `${base}-${n}`;
      if (!(await isTaken(candidate))) return candidate;
    }
    throw fieldProblem('CONFLICT', 'slug', 'Choose a web address for this product.');
  }

  /** Categories and options are small sets: replaced whole on every save. */
  private async replaceStructure(tx: DbOrTx, productId: string, input: ProductInput) {
    await tx.delete(productCategories).where(eq(productCategories.productId, productId));
    const extra = [...new Set(input.categoryIds)].filter((id) => id !== input.primaryCategoryId);
    await tx
      .insert(productCategories)
      .values([
        { productId, categoryId: input.primaryCategoryId, isPrimary: true },
        ...extra.map((categoryId) => ({ productId, categoryId, isPrimary: false })),
      ]);
    await tx.delete(productOptions).where(eq(productOptions.productId, productId));
    if (input.options.length > 0) {
      await tx.insert(productOptions).values(
        input.options.map((option, position) => ({
          productId,
          name: option.name,
          values: option.values,
          position,
        })),
      );
    }
  }

  /**
   * Updates variants that already exist, creates new ones (with their opening stock) and removes
   * the rest — or turns them off when they have stock history that must be kept.
   */
  private async saveVariants(
    tx: DbOrTx,
    productId: string,
    input: ProductInput,
    admin: AdminPrincipal,
    stockSource?: StockSource,
  ) {
    const existing = await tx
      .select({ id: productVariants.id })
      .from(productVariants)
      .where(eq(productVariants.productId, productId));
    const existingIds = new Set(existing.map((v) => v.id));
    const keptIds = new Set<string>();

    for (const [position, variant] of input.variants.entries()) {
      const fields = {
        sku: variant.sku,
        title:
          input.options
            .map((o) => variant.optionValues[o.name])
            .filter(Boolean)
            .join(' / ') || 'Default',
        optionValues: variant.optionValues,
        priceMinor: variant.priceMinor,
        salePriceMinor: variant.salePriceMinor ?? null,
        saleStartsAt: variant.saleStartsAt ? new Date(variant.saleStartsAt) : null,
        saleEndsAt: variant.saleEndsAt ? new Date(variant.saleEndsAt) : null,
        lowStockThreshold: variant.lowStockThreshold,
        weightGrams: variant.weightGrams ?? null,
        barcode: variant.barcode ?? null,
        isActive: variant.isActive,
        position,
      };
      if (variant.id) {
        if (!existingIds.has(variant.id)) {
          throw fieldProblem(
            'VALIDATION_FAILED',
            `variants.${position}`,
            'That variant belongs to another product.',
          );
        }
        keptIds.add(variant.id);
        await tx
          .update(productVariants)
          .set({ ...fields, version: sql`${productVariants.version} + 1` })
          .where(eq(productVariants.id, variant.id));
      } else {
        const [created] = await tx
          .insert(productVariants)
          .values({ ...fields, productId, stockOnHand: 0 })
          .returning({ id: productVariants.id });
        await this.inventory.recordInitialStock(
          tx,
          created!.id,
          variant.initialStock ?? 0,
          { type: 'admin', id: admin.adminId },
          stockSource,
        );
      }
    }

    const removed = [...existingIds].filter((id) => !keptIds.has(id));
    if (removed.length === 0) return;
    const withHistory = await tx
      .selectDistinct({ id: inventoryMovements.variantId })
      .from(inventoryMovements)
      .where(inArray(inventoryMovements.variantId, removed));
    const keep = new Set(withHistory.map((row) => row.id));
    const deletable = removed.filter((id) => !keep.has(id));
    if (keep.size > 0) {
      await tx
        .update(productVariants)
        .set({ isActive: false })
        .where(inArray(productVariants.id, [...keep]));
    }
    if (deletable.length > 0) {
      await tx.delete(productVariants).where(inArray(productVariants.id, deletable));
    }
  }

  private async assertPublishable(id: string, tx: DbOrTx) {
    const [{ active }] = (await tx
      .select({ active: sql<number>`count(*)::int` })
      .from(productVariants)
      .where(and(eq(productVariants.productId, id), eq(productVariants.isActive, true)))) as [
      { active: number },
    ];
    if (active === 0) {
      throw new AppError('CONFLICT', 'Turn on at least one variant before publishing.');
    }
  }

  private async redirect(tx: DbOrTx, from: string, to: string) {
    await tx
      .insert(slugRedirects)
      .values({ entityType: 'product', fromPath: from, toPath: to })
      .onConflictDoUpdate({ target: slugRedirects.fromPath, set: { toPath: to } });
    await tx.update(slugRedirects).set({ toPath: to }).where(eq(slugRedirects.toPath, from));
    await tx.delete(slugRedirects).where(eq(slugRedirects.fromPath, to));
  }

  private record(
    tx: DbOrTx,
    admin: AdminPrincipal,
    request: RequestMeta,
    action: string,
    entityId: string,
    changes: Record<string, unknown>,
  ) {
    return this.audit.record(
      {
        actor: { type: 'admin', id: admin.adminId, display: admin.name },
        action,
        entityType: 'product',
        entityId,
        changes,
        request,
      },
      tx,
    );
  }
}
