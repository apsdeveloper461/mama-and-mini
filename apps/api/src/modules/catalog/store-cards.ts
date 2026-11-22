import type { StoreImage, StoreProductCard } from '@mm/contracts';
import { discountPercent } from '@mm/utils';
import type { ImageRendition } from '../../database/schema';
import { effectivePrice, saleIsActive } from './pricing';

const NEW_FOR_MS = 30 * 24 * 60 * 60 * 1000;

export interface CardProduct {
  id: string;
  slug: string;
  title: string;
  isPopular: boolean;
  publishedAt: Date | null;
}

export interface CardVariant {
  priceMinor: number;
  salePriceMinor: number | null;
  saleStartsAt: Date | null;
  saleEndsAt: Date | null;
  stockOnHand: number;
}

export interface CardImage {
  altText: string;
  width: number | null;
  height: number | null;
  renditions: ImageRendition[];
}

/** A photo for the storefront: every rendition for srcSet, a mid-size one as the fallback src. */
export function toStoreImage(
  image: CardImage,
  publicUrl: (key: string) => string,
): StoreImage | null {
  const renditions = [...image.renditions].sort((a, b) => a.width - b.width);
  if (renditions.length === 0) return null;
  const fallback = renditions.find((r) => r.width >= 640) ?? renditions[renditions.length - 1]!;
  return {
    url: publicUrl(fallback.key),
    alt: image.altText,
    width: image.width ?? fallback.width,
    height: image.height ?? fallback.width,
    srcSet: renditions.map((r) => ({ width: r.width, url: publicUrl(r.key) })),
  };
}

/**
 * The product card customers see (docs/PLAN.md §5.4): the lowest current price among sellable
 * variants, its regular price when that is a sale, and honest badges. Null when nothing is on sale.
 */
export function toStoreCard(
  product: CardProduct,
  activeVariants: CardVariant[],
  image: StoreImage | null,
  now: Date,
): StoreProductCard | null {
  if (activeVariants.length === 0) return null;
  const cheapest = activeVariants.reduce((best, variant) =>
    effectivePrice(variant, now) < effectivePrice(best, now) ? variant : best,
  );
  const priceMinor = effectivePrice(cheapest, now);
  const onSale = saleIsActive(cheapest, now);
  return {
    id: product.id,
    slug: product.slug,
    title: product.title,
    image,
    priceMinor,
    compareAtMinor: onSale ? cheapest.priceMinor : null,
    discountPercent: onSale ? discountPercent(cheapest.priceMinor, priceMinor) : null,
    inStock: activeVariants.some((variant) => variant.stockOnHand > 0),
    isNew:
      product.publishedAt !== null && now.getTime() - product.publishedAt.getTime() < NEW_FOR_MS,
    isBestseller: product.isPopular,
    hasOptions: activeVariants.length > 1,
  };
}
