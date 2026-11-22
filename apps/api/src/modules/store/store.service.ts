import { Inject, Injectable } from '@nestjs/common';
import {
  TRUST_CLAIM_KEYS,
  type StoreHome,
  type StoreNavCategory,
  type StoreProductCard,
  type StoreProductFilters,
  type StoreSite,
} from '@mm/contracts';
import { asc, eq } from 'drizzle-orm';
import { AppError } from '../../common/errors/app-error';
import { DATABASE, type Database } from '../../database/database.module';
import { categories } from '../../database/schema';
import { SettingsService } from '../settings/settings.module';
import { StoreCatalogService } from './store-catalog.service';

/** How many cards a home page row offers (the storefront scrolls them on phones). */
const ROW_SIZE = 12;

/**
 * Site-wide navigation and content, and the home page rows (docs/PLAN.md §5.4). Each row is the
 * first page of its collection, so the home page and "View all" always agree.
 */
@Injectable()
export class StoreService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly settings: SettingsService,
    private readonly catalog: StoreCatalogService,
  ) {}

  async site(): Promise<StoreSite> {
    const [tree, announcement, claims] = await Promise.all([
      this.navigation(),
      this.settings.get('content.announcement'),
      this.settings.get('trust.claims'),
    ]);
    return {
      categories: tree,
      announcement: announcement.enabled
        ? { text: announcement.text, href: announcement.href || null }
        : null,
      trustClaims: TRUST_CLAIM_KEYS.filter((key) => claims[key]),
    };
  }

  async home(): Promise<StoreHome> {
    const [bestsellers, underRs999, newArrivals] = await Promise.all([
      this.row('bestsellers'),
      // A deals row only shows what can be bought today.
      this.row('under-rs-999', { inStock: true }),
      this.row('new-arrivals'),
    ]);
    return { bestsellers, underRs999, newArrivals };
  }

  // ── internals ────────────────────────────────────────────────────────────

  /** The first cards of a collection; a hidden or missing collection is simply an empty row. */
  private async row(
    collection: string,
    filters: Partial<StoreProductFilters> = {},
  ): Promise<StoreProductCard[]> {
    try {
      const list = await this.catalog.list(
        { collection, page: 1, pageSize: ROW_SIZE, ...filters },
        { facets: false },
      );
      return list.data;
    } catch (error) {
      if (error instanceof AppError && error.status === 404) return [];
      throw error;
    }
  }

  /** Visible categories, nested; a hidden category hides everything under it. */
  private async navigation(): Promise<StoreNavCategory[]> {
    const rows = await this.db
      .select({
        id: categories.id,
        parentId: categories.parentId,
        name: categories.name,
        slug: categories.slug,
        path: categories.path,
        audience: categories.audience,
      })
      .from(categories)
      .where(eq(categories.isVisible, true))
      .orderBy(asc(categories.depth), asc(categories.sortOrder), asc(categories.name));

    const nodes = new Map<string, StoreNavCategory>();
    const roots: StoreNavCategory[] = [];
    for (const row of rows) {
      const node: StoreNavCategory = {
        name: row.name,
        slug: row.slug,
        path: row.path,
        audience: row.audience,
        children: [],
      };
      if (row.parentId === null) {
        roots.push(node);
      } else {
        const parent = nodes.get(row.parentId);
        if (!parent) continue; // under a hidden category
        parent.children.push(node);
      }
      nodes.set(row.id, node);
    }
    return roots;
  }
}
