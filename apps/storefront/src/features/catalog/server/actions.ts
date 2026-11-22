'use server';

import {
  STORE_CACHE_TAGS,
  storeProductQuerySchema,
  storeSuggestQuerySchema,
  type StoreProductList,
  type StoreSuggestions,
} from '@mm/contracts';
import { publicApiFetch, storeApi } from '@/lib/api/server';
import { REFRESH_SECONDS } from '@/lib/store-data';

/**
 * How many products the filters being chosen in the mobile sheet would show ("Show 48 products").
 * Input comes from the browser, so it is checked against the API's own contract first.
 */
export async function countProducts(query: string): Promise<number | null> {
  if (typeof query !== 'string' || query.length > 600) return null;
  const params = new URLSearchParams(query);
  params.delete('page');
  params.set('pageSize', '1');
  if (!storeProductQuerySchema.safeParse(Object.fromEntries(params)).success) return null;
  try {
    const list = await publicApiFetch<StoreProductList>(`/v1/store/products?${params}`, {
      revalidate: REFRESH_SECONDS,
      tags: [STORE_CACHE_TAGS.catalog],
    });
    return list.meta.total;
  } catch {
    return null;
  }
}

/** Header type-ahead. Per shopper (their IP is forwarded for rate limiting) and never cached. */
export async function suggestSearch(q: string): Promise<StoreSuggestions | null> {
  const parsed = storeSuggestQuerySchema.safeParse({ q });
  if (!parsed.success) return null;
  try {
    return await storeApi<StoreSuggestions>(
      `/v1/store/search/suggest?${new URLSearchParams({ q: parsed.data.q })}`,
      { auth: false },
    );
  } catch {
    return null;
  }
}
