'use server';

import {
  STORE_CACHE_TAGS,
  storeDeliveryQuerySchema,
  type StoreDeliveryEstimate,
} from '@mm/contracts';
import { publicApiFetch } from '@/lib/api/server';

/** Fee and timing for the shopper's city (shared, cached, refreshed when rates change). */
export async function deliveryEstimate(cityId: string): Promise<StoreDeliveryEstimate | null> {
  const parsed = storeDeliveryQuerySchema.safeParse({ city: cityId });
  if (!parsed.success) return null;
  try {
    return await publicApiFetch<StoreDeliveryEstimate>(
      `/v1/store/shipping/estimate?${new URLSearchParams({ city: parsed.data.city })}`,
      { revalidate: 3600, tags: [STORE_CACHE_TAGS.shipping] },
    );
  } catch {
    return null;
  }
}
