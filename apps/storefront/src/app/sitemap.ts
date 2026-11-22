import { AGE_GROUP_LABELS, AGE_GROUPS, STORE_CACHE_TAGS, type StoreSitemap } from '@mm/contracts';
import type { MetadataRoute } from 'next';
import { connection } from 'next/server';
import { publicApiFetch } from '@/lib/api/server';
import { site } from '@/lib/site';

export const revalidate = 3600;

const absolute = (path: string) => new URL(path, site.url).toString();

/**
 * Every live product, visible category and collection, plus the shop-by-age pages (docs/PLAN.md
 * §13 SEO). Refreshed hourly and whenever staff change the catalog.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const home: MetadataRoute.Sitemap = [
    { url: absolute('/'), changeFrequency: 'daily', priority: 1 },
    ...AGE_GROUPS.map((age) => ({
      url: absolute(`/age/${AGE_GROUP_LABELS[age].slug}`),
      changeFrequency: 'weekly' as const,
      priority: 0.6,
    })),
  ];

  let data: StoreSitemap;
  try {
    data = await publicApiFetch<StoreSitemap>('/v1/store/sitemap', {
      revalidate,
      tags: [STORE_CACHE_TAGS.catalog, STORE_CACHE_TAGS.site],
    });
  } catch {
    // Never cache a sitemap missing the catalog: render it per request until the API answers.
    await connection();
    return home;
  }

  return [
    ...home,
    ...data.categories.map((category) => ({
      url: absolute(`/c/${category.path}`),
      lastModified: category.updatedAt,
      changeFrequency: 'daily' as const,
      priority: category.path.includes('/') ? 0.7 : 0.8,
    })),
    ...data.collections.map((collection) => ({
      url: absolute(`/collections/${collection.slug}`),
      lastModified: collection.updatedAt,
      changeFrequency: 'daily' as const,
      priority: 0.7,
    })),
    ...data.products.map((product) => ({
      url: absolute(`/p/${product.slug}`),
      lastModified: product.updatedAt,
      changeFrequency: 'weekly' as const,
      priority: 0.6,
    })),
  ];
}
