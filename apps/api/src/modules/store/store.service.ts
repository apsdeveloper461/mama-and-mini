import { Inject, Injectable } from '@nestjs/common';
import {
  TRUST_CLAIM_KEYS,
  type StoreHome,
  type StoreNavCategory,
  type StoreProductCard,
  type StoreSite,
} from '@mm/contracts';
import { and, asc, desc, eq, exists, gte, inArray, lt, sql, type SQL } from 'drizzle-orm';
import { DATABASE, type Database } from '../../database/database.module';
import { categories, productImages, products, productVariants } from '../../database/schema';
import { effectivePriceSql } from '../catalog/pricing';
import {
  toStoreCard,
  toStoreImage,
  type CardImage,
  type CardVariant,
} from '../catalog/store-cards';
import { MEDIA_BUCKET, OBJECT_STORAGE, type ObjectStorage } from '../media/storage';
import { SettingsService } from '../settings/settings.module';

/** How many cards a home page row offers (the storefront scrolls them on phones). */
const ROW_SIZE = 12;
const UNDER_PRICE_MINOR = 1_000_00; // "Under Rs 999": pays less than Rs 1,000
const NEW_ARRIVAL_DAYS = 30;

/** Has at least one variant a customer can buy, optionally matching more conditions. */
const sellableVariant = (db: Database, ...conditions: SQL[]) =>
  exists(
    db
      .select({ one: sql`1` })
      .from(productVariants)
      .where(
        and(
          eq(productVariants.productId, products.id),
          eq(productVariants.isActive, true),
          ...conditions,
        ),
      ),
  );

/**
 * What the public storefront reads (docs/PLAN.md §5.4): site-wide navigation and content, and the
 * home page rows. Only active products with something to sell ever leave this service.
 */
@Injectable()
export class StoreService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
    private readonly settings: SettingsService,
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
    const live = and(eq(products.status, 'active'), sellableVariant(this.db));
    const newest = [desc(products.publishedAt), asc(products.id)];
    const [bestsellers, underRs999, newArrivals] = await Promise.all([
      // Until there are orders to count, "bestseller" is the team's own Popular flag.
      this.productIds(and(live, eq(products.isPopular, true)), [
        desc(products.isFeatured),
        ...newest,
      ]),
      this.productIds(
        and(
          eq(products.status, 'active'),
          sellableVariant(
            this.db,
            lt(effectivePriceSql, UNDER_PRICE_MINOR),
            sql`${productVariants.stockOnHand} > 0`,
          ),
        ),
        [desc(products.isFeatured), ...newest],
      ),
      this.productIds(
        and(
          live,
          gte(products.publishedAt, sql`now() - make_interval(days => ${NEW_ARRIVAL_DAYS})`),
        ),
        newest,
      ),
    ]);
    const cards = await this.cards([...bestsellers, ...underRs999, ...newArrivals]);
    const pick = (ids: string[]) => ids.flatMap((id) => cards.get(id) ?? []);
    return {
      bestsellers: pick(bestsellers),
      underRs999: pick(underRs999),
      newArrivals: pick(newArrivals),
    };
  }

  // ── internals ────────────────────────────────────────────────────────────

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

  private async productIds(where: SQL | undefined, orderBy: SQL[]): Promise<string[]> {
    const rows = await this.db
      .select({ id: products.id })
      .from(products)
      .where(where)
      .orderBy(...orderBy)
      .limit(ROW_SIZE);
    return rows.map((row) => row.id);
  }

  /** Cards for these products, built from their sellable variants and main photo. */
  private async cards(productIds: string[]): Promise<Map<string, StoreProductCard>> {
    const ids = [...new Set(productIds)];
    if (ids.length === 0) return new Map();
    const [productRows, variantRows, imageRows] = await Promise.all([
      this.db
        .select({
          id: products.id,
          slug: products.slug,
          title: products.title,
          isPopular: products.isPopular,
          publishedAt: products.publishedAt,
        })
        .from(products)
        .where(inArray(products.id, ids)),
      this.db
        .select({
          productId: productVariants.productId,
          priceMinor: productVariants.priceMinor,
          salePriceMinor: productVariants.salePriceMinor,
          saleStartsAt: productVariants.saleStartsAt,
          saleEndsAt: productVariants.saleEndsAt,
          stockOnHand: productVariants.stockOnHand,
        })
        .from(productVariants)
        .where(and(inArray(productVariants.productId, ids), eq(productVariants.isActive, true))),
      this.db
        .selectDistinctOn([productImages.productId], {
          productId: productImages.productId,
          altText: productImages.altText,
          width: productImages.width,
          height: productImages.height,
          renditions: productImages.renditions,
        })
        .from(productImages)
        .where(inArray(productImages.productId, ids))
        .orderBy(productImages.productId, asc(productImages.position)),
    ]);

    const variants = new Map<string, CardVariant[]>();
    for (const { productId, ...variant } of variantRows) {
      variants.set(productId, [...(variants.get(productId) ?? []), variant]);
    }
    const images = new Map<string, CardImage>(imageRows.map((row) => [row.productId, row]));
    const publicUrl = (key: string) => this.storage.publicUrl(MEDIA_BUCKET, key);
    const now = new Date();

    const cards = new Map<string, StoreProductCard>();
    for (const product of productRows) {
      const image = images.get(product.id);
      const card = toStoreCard(
        product,
        variants.get(product.id) ?? [],
        image ? toStoreImage(image, publicUrl) : null,
        now,
      );
      if (card) cards.set(product.id, card);
    }
    return cards;
  }
}
