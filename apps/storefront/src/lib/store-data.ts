import 'server-only';
import {
  STORE_CACHE_TAGS,
  type StoreHome,
  type StoreSite,
  type TrustClaimKey,
} from '@mm/contracts';
import { connection } from 'next/server';
import { cache } from 'react';
import { publicApiFetch } from './api/server';
import { NAV_CATEGORIES, toNavCategories, type NavCategory } from './site';

/** Pages refresh on this timer even if a refresh request from the API never arrives. */
export const REFRESH_SECONDS = 300;

export type SiteData = {
  categories: NavCategory[];
  announcement: StoreSite['announcement'];
  trustClaims: TrustClaimKey[];
};

const EMPTY_HOME: StoreHome = { bestsellers: [], underRs999: [], newArrivals: [] };

/**
 * The API couldn't be reached. A fallback page must never be cached: during a build (CI builds run
 * without the API) this makes the page render per request instead, and during a background refresh
 * it aborts the refresh so visitors keep the last good page.
 */
async function unavailable(what: string, error: unknown): Promise<void> {
  console.warn(
    `[store-data] ${what} unavailable: ${error instanceof Error ? error.message : error}`,
  );
  await connection();
}

/** Menus, announcement and confirmed trust claims: shared by every page, cached by tag. */
export const getSite = cache(async (): Promise<SiteData> => {
  try {
    const site = await publicApiFetch<StoreSite>('/v1/store/site', {
      revalidate: REFRESH_SECONDS,
      tags: [STORE_CACHE_TAGS.site],
    });
    return {
      categories: toNavCategories(site.categories),
      announcement: site.announcement,
      trustClaims: site.trustClaims,
    };
  } catch (error) {
    await unavailable('site data', error);
    return { categories: NAV_CATEGORIES, announcement: null, trustClaims: [] };
  }
});

/** Home page product rows. An empty row simply isn't shown. */
export const getHome = cache(async (): Promise<StoreHome> => {
  try {
    return await publicApiFetch<StoreHome>('/v1/store/home', {
      revalidate: REFRESH_SECONDS,
      tags: [STORE_CACHE_TAGS.home, STORE_CACHE_TAGS.catalog],
    });
  } catch (error) {
    await unavailable('home rows', error);
    return EMPTY_HOME;
  }
});
