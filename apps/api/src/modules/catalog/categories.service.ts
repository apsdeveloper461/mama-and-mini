import { Inject, Injectable } from '@nestjs/common';
import {
  CATEGORY_MAX_DEPTH,
  categoryCreateSchema,
  categoryUpdateSchema,
  type AdminCategory,
  type CategoryMove,
} from '@mm/contracts';
import { slugify } from '@mm/utils';
import { and, asc, eq, isNull, like, ne, or, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { AppError } from '../../common/errors/app-error';
import type { AppRequest } from '../../common/http/app-request';
import type { AdminPrincipal } from '../../common/security/principal';
import { DATABASE, type Database, type DbOrTx } from '../../database/database.module';
import { categories, productCategories, slugRedirects } from '../../database/schema';
import { AuditService } from '../audit/audit.module';
import { StorefrontRevalidator } from '../storefront/storefront-revalidator';
import { fieldProblem } from './catalog-errors';

type CategoryRow = typeof categories.$inferSelect;
type CreateInput = z.output<typeof categoryCreateSchema>;
type UpdateInput = z.output<typeof categoryUpdateSchema>;
type RequestMeta = Pick<AppRequest, 'clientIp' | 'headers' | 'id'>;

/** Storefront URL of a category path, as stored in slug_redirects. */
const categoryUrl = (path: string) => `/c/${path}`;
/** The category itself and everything under it. */
const subtreeOf = (path: string) =>
  or(eq(categories.path, path), like(categories.path, `${path}/%`));

/**
 * The category tree (docs/PLAN.md §4.1, §5.5): at most three levels, paths like
 * "mini-world/toys-and-games", children inheriting the top level's audience. Renames and moves
 * rewrite the whole subtree and leave 301 redirects behind.
 */
@Injectable()
export class CategoriesService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly revalidator: StorefrontRevalidator,
  ) {}

  async list(): Promise<AdminCategory[]> {
    const rows = await this.db
      .select({
        category: categories,
        productCount: sql<number>`(
          SELECT count(DISTINCT ${productCategories.productId})::int FROM ${productCategories}
           WHERE ${productCategories.categoryId} = ${categories.id})`,
      })
      .from(categories)
      .orderBy(asc(categories.sortOrder), asc(categories.name));

    const children = new Map<string | null, typeof rows>();
    for (const row of rows) {
      const key = row.category.parentId;
      children.set(key, [...(children.get(key) ?? []), row]);
    }
    const ordered: AdminCategory[] = [];
    const visit = (parentId: string | null) => {
      for (const row of children.get(parentId) ?? []) {
        ordered.push(toAdmin(row.category, row.productCount));
        visit(row.category.id);
      }
    };
    visit(null);
    return ordered;
  }

  async create(input: CreateInput, admin: AdminPrincipal, request: RequestMeta) {
    const created = await this.db.transaction(async (tx) => {
      const parent = input.parentId ? await this.find(input.parentId, tx) : null;
      if (input.parentId && !parent) {
        throw fieldProblem(
          'VALIDATION_FAILED',
          'parentId',
          'That parent category no longer exists.',
        );
      }
      const depth = (parent?.depth ?? 0) + 1;
      if (depth > CATEGORY_MAX_DEPTH) {
        throw fieldProblem(
          'VALIDATION_FAILED',
          'parentId',
          `Categories can be at most ${CATEGORY_MAX_DEPTH} levels deep.`,
        );
      }
      const slug = this.slugFor(input.slug, input.name);
      const path = parent ? `${parent.path}/${slug}` : slug;
      await this.assertPathFree(path, tx);

      const [{ next }] = (await tx
        .select({ next: sql<number>`coalesce(max(${categories.sortOrder}) + 1, 0)::int` })
        .from(categories)
        .where(parent ? eq(categories.parentId, parent.id) : isNull(categories.parentId))) as [
        { next: number },
      ];

      const [row] = await tx
        .insert(categories)
        .values({
          parentId: parent?.id ?? null,
          name: input.name,
          slug,
          path,
          depth,
          // Children always follow their top-level category's audience.
          audience: parent ? parent.audience : (input.audience ?? null),
          description: input.description ?? null,
          isVisible: input.isVisible ?? true,
          seoTitle: input.seoTitle ?? null,
          seoDescription: input.seoDescription ?? null,
          sortOrder: next,
        })
        .returning();
      await this.record(tx, admin, request, 'category.create', row!.id, { path });
      return row!;
    });
    await this.revalidator.navigationChanged();
    return toAdmin(created, 0);
  }

  async update(id: string, input: UpdateInput, admin: AdminPrincipal, request: RequestMeta) {
    await this.db.transaction(async (tx) => {
      const current = await this.require(id, tx);
      const name = input.name ?? current.name;
      // Renaming keeps the web address; it changes only when the slug itself is edited.
      const slug = input.slug ?? current.slug;
      const parentPath = current.path.slice(0, current.path.length - current.slug.length);
      const path = `${parentPath}${slug}`;
      if (path !== current.path) {
        await this.assertPathFree(path, tx);
        await this.rewriteSubtree(tx, current.path, path, 0);
      }
      await tx
        .update(categories)
        .set({
          name,
          slug,
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.isVisible !== undefined ? { isVisible: input.isVisible } : {}),
          ...(input.seoTitle !== undefined ? { seoTitle: input.seoTitle } : {}),
          ...(input.seoDescription !== undefined ? { seoDescription: input.seoDescription } : {}),
        })
        .where(eq(categories.id, id));
      if (
        current.depth === 1 &&
        input.audience !== undefined &&
        input.audience !== current.audience
      ) {
        await tx.update(categories).set({ audience: input.audience }).where(subtreeOf(path));
      }
      await this.record(tx, admin, request, 'category.update', id, {
        fields: Object.keys(input),
        ...(path !== current.path ? { from: current.path, to: path } : {}),
      });
    });
    await this.revalidator.navigationChanged();
    return this.one(id);
  }

  /** Moves a category (and everything under it) to a new parent and/or position. */
  async move(id: string, input: CategoryMove, admin: AdminPrincipal, request: RequestMeta) {
    await this.db.transaction(async (tx) => {
      const current = await this.require(id, tx);
      const parent = input.parentId ? await this.find(input.parentId, tx) : null;
      if (input.parentId && !parent) {
        throw fieldProblem(
          'VALIDATION_FAILED',
          'parentId',
          'That parent category no longer exists.',
        );
      }
      if (parent && (parent.id === id || parent.path.startsWith(`${current.path}/`))) {
        throw fieldProblem(
          'VALIDATION_FAILED',
          'parentId',
          "A category can't move inside itself or one of its subcategories.",
        );
      }

      if ((parent?.id ?? null) !== current.parentId) {
        const [{ deepest }] = (await tx
          .select({ deepest: sql<number>`max(${categories.depth})::int` })
          .from(categories)
          .where(subtreeOf(current.path))) as [{ deepest: number }];
        const shift = (parent?.depth ?? 0) + 1 - current.depth;
        if (deepest + shift > CATEGORY_MAX_DEPTH) {
          throw fieldProblem(
            'VALIDATION_FAILED',
            'parentId',
            `That would make the tree deeper than ${CATEGORY_MAX_DEPTH} levels.`,
          );
        }
        const path = parent ? `${parent.path}/${current.slug}` : current.slug;
        await this.assertPathFree(path, tx);
        await this.rewriteSubtree(tx, current.path, path, shift);
        await tx
          .update(categories)
          .set({
            parentId: parent?.id ?? null,
            ...(parent ? { audience: parent.audience } : {}),
          })
          .where(eq(categories.id, id));
        if (parent) {
          await tx.update(categories).set({ audience: parent.audience }).where(subtreeOf(path));
        }
      }

      const siblings = await tx
        .select({ id: categories.id })
        .from(categories)
        .where(
          and(
            parent ? eq(categories.parentId, parent.id) : isNull(categories.parentId),
            ne(categories.id, id),
          ),
        )
        .orderBy(asc(categories.sortOrder), asc(categories.name));
      const order = siblings.map((s) => s.id);
      order.splice(Math.min(input.position, order.length), 0, id);
      for (const [index, siblingId] of order.entries()) {
        await tx.update(categories).set({ sortOrder: index }).where(eq(categories.id, siblingId));
      }
      await this.record(tx, admin, request, 'category.move', id, {
        parentId: parent?.id ?? null,
        position: input.position,
      });
    });
    await this.revalidator.navigationChanged();
    return this.one(id);
  }

  /** Only empty categories can be deleted; otherwise hide them or move their contents first. */
  async remove(id: string, admin: AdminPrincipal, request: RequestMeta): Promise<void> {
    await this.db.transaction(async (tx) => {
      const current = await this.require(id, tx);
      const [{ children }] = (await tx
        .select({ children: sql<number>`count(*)::int` })
        .from(categories)
        .where(eq(categories.parentId, id))) as [{ children: number }];
      if (children > 0) {
        throw new AppError('CONFLICT', 'Move or delete its subcategories first.');
      }
      const [{ products }] = (await tx
        .select({ products: sql<number>`count(DISTINCT ${productCategories.productId})::int` })
        .from(productCategories)
        .where(eq(productCategories.categoryId, id))) as [{ products: number }];
      if (products > 0) {
        throw new AppError(
          'CONFLICT',
          `${products} ${products === 1 ? 'product uses' : 'products use'} this category. Move ${products === 1 ? 'it' : 'them'} first, or hide the category instead.`,
        );
      }
      await tx.delete(categories).where(eq(categories.id, id));
      await this.record(tx, admin, request, 'category.delete', id, { path: current.path });
    });
    await this.revalidator.navigationChanged();
  }

  // ── internals ────────────────────────────────────────────────────────────

  private async one(id: string): Promise<AdminCategory> {
    const found = (await this.list()).find((category) => category.id === id);
    if (!found) throw AppError.notFound('Category not found.');
    return found;
  }

  private async find(id: string, tx: DbOrTx): Promise<CategoryRow | null> {
    const [row] = await tx.select().from(categories).where(eq(categories.id, id)).limit(1);
    return row ?? null;
  }

  private async require(id: string, tx: DbOrTx): Promise<CategoryRow> {
    const row = await this.find(id, tx);
    if (!row) throw AppError.notFound('Category not found.');
    return row;
  }

  private slugFor(explicit: string | undefined, name: string): string {
    const slug = explicit ?? slugify(name);
    if (!slug) {
      throw fieldProblem(
        'VALIDATION_FAILED',
        'slug',
        'Add a web address using letters or numbers.',
      );
    }
    return slug;
  }

  private async assertPathFree(path: string, tx: DbOrTx): Promise<void> {
    const [taken] = await tx
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.path, path))
      .limit(1);
    if (taken) {
      throw fieldProblem(
        'CONFLICT',
        'slug',
        'Another category in the same place already uses this web address.',
      );
    }
  }

  /** New path (and depth) for a category and its descendants, plus 301s from the old URLs. */
  private async rewriteSubtree(tx: DbOrTx, from: string, to: string, depthShift: number) {
    const moved = await tx
      .update(categories)
      .set({
        path: sql`${to} || substr(${categories.path}, ${from.length + 1})`,
        depth: sql`${categories.depth} + ${depthShift}`,
      })
      .where(subtreeOf(from))
      .returning({ path: categories.path });

    for (const { path } of moved) {
      const oldPath = `${from}${path.slice(to.length)}`;
      await tx
        .insert(slugRedirects)
        .values({
          entityType: 'category',
          fromPath: categoryUrl(oldPath),
          toPath: categoryUrl(path),
        })
        .onConflictDoUpdate({ target: slugRedirects.fromPath, set: { toPath: categoryUrl(path) } });
    }
    // Earlier redirects into the moved URLs now point straight at the new ones (no chains), and a
    // URL that is live again is no longer redirected.
    await tx
      .update(slugRedirects)
      .set({
        toPath: sql`${categoryUrl(to)} || substr(${slugRedirects.toPath}, ${categoryUrl(from).length + 1})`,
      })
      .where(
        or(
          eq(slugRedirects.toPath, categoryUrl(from)),
          like(slugRedirects.toPath, `${categoryUrl(from)}/%`),
        ),
      );
    await tx
      .delete(slugRedirects)
      .where(
        or(
          eq(slugRedirects.fromPath, categoryUrl(to)),
          like(slugRedirects.fromPath, `${categoryUrl(to)}/%`),
        ),
      );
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
        entityType: 'category',
        entityId,
        changes,
        request,
      },
      tx,
    );
  }
}

function toAdmin(row: CategoryRow, productCount: number): AdminCategory {
  return {
    id: row.id,
    parentId: row.parentId,
    name: row.name,
    slug: row.slug,
    path: row.path,
    depth: row.depth,
    audience: row.audience,
    description: row.description,
    isVisible: row.isVisible,
    sortOrder: row.sortOrder,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    productCount,
  };
}
