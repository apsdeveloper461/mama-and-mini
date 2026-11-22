import 'server-only';
import {
  STORE_CACHE_TAGS,
  type StoreCategory,
  type StoreCollection,
  type StoreProductList,
} from '@mm/contracts';
import { cache } from 'react';
import { ApiError, publicApiFetch } from '@/lib/api/server';
import { REFRESH_SECONDS } from '@/lib/store-data';
import { apiQuery, type ListingScope, type ListingState } from '../listing-params';

/** Catalog reads are shared by every visitor and refreshed when staff change the catalog. */
const CATALOG_CACHE = { revalidate: REFRESH_SECONDS, tags: [STORE_CACHE_TAGS.catalog] };

/** A 404 from the API means "no such page" here; anything else is a real error. */
async function orNull<T>(load: () => Promise<T>): Promise<T | null> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof ApiError && error.problem.status === 404) return null;
    throw error;
  }
}

export const getCategory = cache((path: string) =>
  orNull(() =>
    publicApiFetch<StoreCategory>(
      `/v1/store/categories/${path.split('/').map(encodeURIComponent).join('/')}`,
      CATALOG_CACHE,
    ),
  ),
);

export const getCollection = cache((slug: string) =>
  orNull(() =>
    publicApiFetch<StoreCollection>(
      `/v1/store/collections/${encodeURIComponent(slug)}`,
      CATALOG_CACHE,
    ),
  ),
);

export function getListing(scope: ListingScope, state: ListingState) {
  return orNull(() =>
    publicApiFetch<StoreProductList>(`/v1/store/products?${apiQuery(scope, state)}`, CATALOG_CACHE),
  );
}

/** Where a renamed category, product or collection moved (followed with a permanent redirect). */
export async function findRedirect(path: string): Promise<string | null> {
  const found = await orNull(() =>
    publicApiFetch<{ to: string }>(
      `/v1/store/redirects?${new URLSearchParams({ path })}`,
      CATALOG_CACHE,
    ),
  );
  return found?.to ?? null;
}
