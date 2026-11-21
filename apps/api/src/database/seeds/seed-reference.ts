import { slugify } from '@mm/utils';
import { and, eq, sql } from 'drizzle-orm';
import type { Database } from '../database.module';
import {
  categories,
  cities,
  collections,
  countries,
  importCategoryMappings,
  regions,
  shippingRates,
  shippingZones,
  storeSettings,
} from '../schema';
import { CATEGORY_TREE } from '@mm/contracts';
import {
  CITIES,
  COLLECTIONS,
  DEFAULT_SETTINGS,
  HHC_CATEGORY_MAPPINGS,
  PAKISTAN,
  REGIONS,
  ZONES,
} from './reference-data';

export interface SeedSummary {
  regions: number;
  cities: number;
  categories: number;
  collections: number;
  settings: number;
}

/**
 * Idempotent reference seed for every environment (PLAN §8.6). It only inserts missing rows
 * (ON CONFLICT DO NOTHING), so running it again never overwrites changes made in the admin.
 */
export async function seedReference(db: Database): Promise<SeedSummary> {
  return db.transaction(async (tx) => {
    await tx
      .insert(countries)
      .values({ code: PAKISTAN.code, name: PAKISTAN.name, isEnabled: true, sortOrder: 0 })
      .onConflictDoNothing();

    await tx
      .insert(regions)
      .values(
        REGIONS.map((r, index) => ({
          countryCode: PAKISTAN.code,
          code: r.code,
          name: r.name,
          sortOrder: index,
        })),
      )
      .onConflictDoNothing();
    const regionRows = await tx
      .select()
      .from(regions)
      .where(eq(regions.countryCode, PAKISTAN.code));
    const regionId = new Map(regionRows.map((r) => [r.code, r.id]));

    await tx
      .insert(shippingZones)
      .values(ZONES.map((z) => ({ name: z.name, description: z.description })))
      .onConflictDoNothing();
    const zoneRows = await tx.select().from(shippingZones);
    const zoneId = new Map(zoneRows.map((z) => [z.name, z.id]));

    await tx
      .insert(shippingRates)
      .values(
        ZONES.map((z) => ({
          zoneId: zoneId.get(z.name)!,
          feeMinor: z.feeMinor,
          etaMinDays: z.etaMinDays,
          etaMaxDays: z.etaMaxDays,
          isActive: false,
        })),
      )
      .onConflictDoNothing();

    await tx
      .insert(cities)
      .values(
        CITIES.map((c) => ({
          regionId: regionId.get(c.region)!,
          name: c.name,
          zoneId: zoneId.get(c.zone)!,
        })),
      )
      .onConflictDoNothing();

    let sortOrder = 0;
    const insertLevel = async (
      nodes: typeof CATEGORY_TREE,
      parent: { id: string; path: string; depth: number; audience: string | null } | null,
    ): Promise<void> => {
      for (const node of nodes) {
        const slug = slugify(node.name);
        const path = parent ? `${parent.path}/${slug}` : slug;
        const audience = node.audience ?? (parent?.audience as typeof node.audience) ?? null;
        await tx
          .insert(categories)
          .values({
            parentId: parent?.id ?? null,
            name: node.name,
            slug,
            path,
            depth: (parent?.depth ?? 0) + 1,
            audience,
            sortOrder: sortOrder++,
          })
          .onConflictDoNothing({ target: categories.path });
        const [row] = await tx.select().from(categories).where(eq(categories.path, path));
        if (row && node.children) {
          await insertLevel(node.children, {
            id: row.id,
            path,
            depth: row.depth,
            audience: row.audience,
          });
        }
      }
    };
    await insertLevel(CATEGORY_TREE, null);

    await tx
      .insert(collections)
      .values(
        COLLECTIONS.map((c, index) => ({
          slug: c.slug,
          title: c.title,
          description: c.description,
          kind: c.rule ? ('rule' as const) : ('manual' as const),
          rule: c.rule,
          sortOrder: index,
        })),
      )
      .onConflictDoNothing({ target: collections.slug });

    for (const mapping of HHC_CATEGORY_MAPPINGS) {
      const [category] = await tx
        .select({ id: categories.id })
        .from(categories)
        .where(eq(categories.path, mapping.path));
      if (!category) continue;
      const existing = await tx
        .select({ id: importCategoryMappings.id })
        .from(importCategoryMappings)
        .where(
          and(
            eq(importCategoryMappings.source, 'hhc'),
            sql`lower(${importCategoryMappings.sourceCategory}) = lower(${mapping.source})`,
          ),
        );
      if (existing.length === 0) {
        await tx
          .insert(importCategoryMappings)
          .values({ source: 'hhc', sourceCategory: mapping.source, categoryId: category.id });
      }
    }

    await tx
      .insert(storeSettings)
      .values(Object.entries(DEFAULT_SETTINGS).map(([key, value]) => ({ key, value })))
      .onConflictDoNothing();

    const count = async (
      table:
        | typeof regions
        | typeof cities
        | typeof categories
        | typeof collections
        | typeof storeSettings,
    ) => (await tx.select({ n: sql<number>`count(*)::int` }).from(table))[0]!.n;

    return {
      regions: await count(regions),
      cities: await count(cities),
      categories: await count(categories),
      collections: await count(collections),
      settings: await count(storeSettings),
    };
  });
}
