import 'server-only';
import { STORE_CACHE_TAGS, type StoreFeaturedReviews, type StoreReviewPage } from '@mm/contracts';
import { cache } from 'react';
import { publicApiFetch } from '@/lib/api/server';
import { REFRESH_SECONDS } from '@/lib/store-data';

const EMPTY_PAGE: StoreReviewPage = {
  data: [],
  meta: { page: 1, pageSize: 6, total: 0, totalPages: 1 },
  summary: { count: 0, average: null, distribution: [0, 0, 0, 0, 0], photoCount: 0 },
};

/**
 * Approved reviews for a product page, cached with the product: moderating a review refreshes the
 * product's tag. If the API can't be reached the page still renders, just without reviews.
 */
export const getProductReviews = cache(
  async (productId: string, slug: string, page = 1): Promise<StoreReviewPage> => {
    try {
      return await publicApiFetch<StoreReviewPage>(
        `/v1/store/products/${productId}/reviews?page=${page}`,
        { revalidate: REFRESH_SECONDS, tags: [STORE_CACHE_TAGS.product(slug)] },
      );
    } catch (error) {
      console.warn(
        `[reviews] unavailable for ${slug}: ${error instanceof Error ? error.message : error}`,
      );
      return EMPTY_PAGE;
    }
  },
);

/** The homepage photo-review section; empty (and hidden) until enough approved photo reviews. */
export const getFeaturedReviews = cache(async (): Promise<StoreFeaturedReviews> => {
  try {
    return await publicApiFetch<StoreFeaturedReviews>('/v1/store/reviews/featured', {
      revalidate: REFRESH_SECONDS,
      tags: [STORE_CACHE_TAGS.home],
    });
  } catch {
    return { data: [] };
  }
});
