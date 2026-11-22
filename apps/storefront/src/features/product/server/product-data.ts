import 'server-only';
import { STORE_CACHE_TAGS, type StoreCityList, type StoreProductDetail } from '@mm/contracts';
import { cache } from 'react';
import { nullIfNotFound, publicApiFetch } from '@/lib/api/server';
import { REFRESH_SECONDS } from '@/lib/store-data';

/**
 * The product, refreshed when staff change it (its own tag) or anything else in the catalog (its
 * related products and prices).
 */
export const getProduct = cache((slug: string) =>
  nullIfNotFound(() =>
    publicApiFetch<StoreProductDetail>(`/v1/store/products/${encodeURIComponent(slug)}`, {
      revalidate: REFRESH_SECONDS,
      tags: [STORE_CACHE_TAGS.product(slug), STORE_CACHE_TAGS.catalog],
    }),
  ),
);

/** Cities for the delivery estimate; an unreachable API just hides the picker. */
export const getCities = cache(async (): Promise<StoreCityList['cities']> => {
  try {
    const list = await publicApiFetch<StoreCityList>('/v1/store/shipping/cities', {
      revalidate: 3600,
      tags: [STORE_CACHE_TAGS.shipping],
    });
    return list.cities;
  } catch {
    return [];
  }
});
