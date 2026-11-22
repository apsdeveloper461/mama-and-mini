import { Global, Inject, Injectable, Logger, Module, OnModuleInit } from '@nestjs/common';
import { STORE_CACHE_TAGS } from '@mm/contracts';
import { and, eq, inArray } from 'drizzle-orm';
import { AppConfig } from '../../config/app-config';
import { DATABASE, type Database } from '../../database/database.module';
import { products, productVariants } from '../../database/schema';
import { hmac } from '../auth/crypto';
import { JobRunner, PermanentJobError } from '../jobs/job-runner';
import { runAfterResponse } from '../jobs/jobs.module';

export const STOREFRONT_REVALIDATE_JOB = 'storefront.revalidate';
const MAX_PRODUCT_TAGS = 100;

/** Signs a refresh request: the storefront accepts it only with this signature and a fresh timestamp. */
export function revalidationSignature(secret: string, timestamp: string, body: string): string {
  return hmac(secret, `${timestamp}.${body}`);
}

/**
 * Tells the storefront which cached pages are out of date after staff change the catalog or
 * settings (docs/PLAN.md §7.1 "Rendering & caching"). Goes through the jobs outbox so a slow or
 * unreachable storefront never fails the admin's save; pages also refresh on a timer as a fallback.
 */
@Injectable()
export class StorefrontRevalidator implements OnModuleInit {
  private readonly logger = new Logger('StorefrontRevalidator');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly config: AppConfig,
    private readonly jobs: JobRunner,
  ) {}

  onModuleInit(): void {
    this.jobs.register(STOREFRONT_REVALIDATE_JOB, (payload) => this.send(payload));
  }

  /** Product pages, listings and the home page that show these products. */
  catalogChanged(productSlugs: string[] = []): Promise<void> {
    return this.request([
      STORE_CACHE_TAGS.catalog,
      STORE_CACHE_TAGS.home,
      ...productSlugs.map(STORE_CACHE_TAGS.product),
    ]);
  }

  /**
   * After photos, stock or imported prices changed. Only products customers can see matter; a
   * very large batch refreshes listings now and leaves product pages to their own timer.
   */
  async productsChanged(productIds: string[]): Promise<void> {
    const ids = [...new Set(productIds)];
    if (ids.length === 0 || !this.config.env.STOREFRONT_REVALIDATE_URL) return;
    const visible = await this.db
      .select({ slug: products.slug })
      .from(products)
      .where(and(inArray(products.id, ids), eq(products.status, 'active')));
    if (visible.length === 0) return;
    const slugs = visible.map((row) => row.slug);
    return this.catalogChanged(slugs.length > MAX_PRODUCT_TAGS ? [] : slugs);
  }

  async variantsChanged(variantIds: string[]): Promise<void> {
    const ids = [...new Set(variantIds)];
    if (ids.length === 0 || !this.config.env.STOREFRONT_REVALIDATE_URL) return;
    const rows = await this.db
      .selectDistinct({ productId: productVariants.productId })
      .from(productVariants)
      .where(inArray(productVariants.id, ids));
    return this.productsChanged(rows.map((row) => row.productId));
  }

  /** Menus and category pages. */
  navigationChanged(): Promise<void> {
    return this.request([STORE_CACHE_TAGS.site, STORE_CACHE_TAGS.catalog, STORE_CACHE_TAGS.home]);
  }

  /** Delivery cities, zones and rates (the product page's delivery estimate). */
  shippingChanged(): Promise<void> {
    return this.request([STORE_CACHE_TAGS.shipping]);
  }

  /** Announcement bar, trust claims and other site-wide content. */
  siteChanged(): Promise<void> {
    return this.request([STORE_CACHE_TAGS.site, STORE_CACHE_TAGS.home]);
  }

  private async request(tags: string[]): Promise<void> {
    if (!this.config.env.STOREFRONT_REVALIDATE_URL) return;
    try {
      const id = await this.jobs.enqueue(this.db, {
        type: STOREFRONT_REVALIDATE_JOB,
        payload: { tags: [...new Set(tags)] },
        maxAttempts: 3,
      });
      runAfterResponse(this.jobs, [id]);
    } catch (error) {
      // A missed refresh only delays changes until the pages' own refresh timer.
      this.logger.warn({ err: error }, 'Could not queue a storefront refresh');
    }
  }

  private async send(payload: Record<string, unknown>): Promise<void> {
    const url = this.config.env.STOREFRONT_REVALIDATE_URL;
    const secret = this.config.env.REVALIDATE_SECRET;
    if (!url || !secret) return;
    const tags = Array.isArray(payload.tags)
      ? payload.tags.filter((t) => typeof t === 'string')
      : [];
    if (tags.length === 0) throw new PermanentJobError('No tags to refresh');
    const body = JSON.stringify({ tags });
    const timestamp = String(Date.now());
    const response = await fetch(url, {
      method: 'POST',
      signal: AbortSignal.timeout(5_000),
      headers: {
        'content-type': 'application/json',
        'x-mm-timestamp': timestamp,
        'x-mm-signature': revalidationSignature(secret, timestamp, body),
      },
      body,
    });
    if (response.status === 401 || response.status === 400) {
      throw new PermanentJobError(`Storefront refused the refresh: ${response.status}`);
    }
    if (!response.ok) throw new Error(`Storefront refresh failed: ${response.status}`);
  }
}

@Global()
@Module({ providers: [StorefrontRevalidator], exports: [StorefrontRevalidator] })
export class StorefrontModule {}
