import type { StoreImage, StoreProductCard } from '@mm/contracts';
import { Badge, Price, cn, type BadgeProps } from '@mm/ui/server';
import { ImageOff } from 'lucide-react';
import Link from 'next/link';

/** Card widths at each breakpoint, so the browser downloads the smallest rendition that fits. */
export const CARD_IMAGE_SIZES =
  '(min-width: 1440px) 320px, (min-width: 1024px) 24vw, (min-width: 640px) 32vw, 44vw';

type CardBadge = { label: string; tone: NonNullable<BadgeProps['tone']> };

/** At most two, most useful first (docs/PLAN.md §5.4): stock and savings before merchandising. */
export function cardBadges(card: StoreProductCard): CardBadge[] {
  const badges: CardBadge[] = [];
  if (!card.inStock) badges.push({ label: 'Out of stock', tone: 'muted' });
  if (card.discountPercent) badges.push({ label: `Sale −${card.discountPercent}%`, tone: 'sale' });
  if (card.isBestseller) badges.push({ label: 'Bestseller', tone: 'bestseller' });
  if (card.isNew) badges.push({ label: 'New', tone: 'new' });
  return badges.slice(0, 2);
}

export function ProductImage({
  image,
  sizes,
  priority = false,
  className,
}: {
  image: StoreImage | null;
  sizes: string;
  priority?: boolean;
  className?: string;
}) {
  if (!image) {
    return (
      <span
        className={cn('grid place-items-center bg-surface-muted text-ink-subtle', className)}
        aria-hidden
      >
        <ImageOff className="size-8" strokeWidth={1.5} />
      </span>
    );
  }
  return (
    // Pre-sized WebP renditions from the media pipeline (docs/PLAN.md §7.1 Images): the browser
    // picks one from srcSet, so there's nothing left for an image optimiser to do.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={image.url}
      srcSet={image.srcSet.map((source) => `${source.url} ${source.width}w`).join(', ')}
      sizes={sizes}
      alt={image.alt}
      width={image.width}
      height={image.height}
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : undefined}
      decoding="async"
      className={cn('object-cover', className)}
    />
  );
}

/**
 * Photo-first product card on cream (docs/PLAN.md §2.1, §5.4): 1:1 photo, up to two honest badges,
 * a two-line title and the current price with its regular price when on sale. The whole card is
 * one link; wishlist and quick add join with those features.
 */
export function ProductCard({
  card,
  sizes = CARD_IMAGE_SIZES,
  priority = false,
  className,
}: {
  card: StoreProductCard;
  /** The card's rendered width at each breakpoint (rows and grids differ). */
  sizes?: string;
  /** For the first cards on a listing, which are usually in the first screen. */
  priority?: boolean;
  className?: string;
}) {
  const badges = cardBadges(card);
  return (
    <article
      className={cn(
        'group relative flex h-full flex-col overflow-hidden rounded-lg border border-line bg-surface',
        'transition-[transform,box-shadow] duration-200 hover:-translate-y-1 hover:shadow-e2 active:translate-y-0',
        'focus-within:shadow-e2 motion-reduce:transition-none motion-reduce:hover:translate-y-0',
        className,
      )}
    >
      <div className="product-card-media relative aspect-square overflow-hidden bg-canvas">
        <ProductImage
          image={card.image}
          sizes={sizes}
          priority={priority}
          className={cn('size-full', !card.inStock && 'opacity-70')}
        />
        {badges.length > 0 ? (
          <ul className="absolute top-2 left-2 flex flex-col items-start gap-1">
            {badges.map((badge) => (
              <li key={badge.label}>
                <Badge tone={badge.tone}>{badge.label}</Badge>
              </li>
            ))}
          </ul>
        ) : null}
        <span
          aria-hidden="true"
          className="product-card-hint absolute right-2 bottom-2 rounded-full bg-surface/95 px-3 py-1 text-meta font-medium text-ink shadow-e1"
        >
          View
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-3 sm:p-4">
        <h3 className="line-clamp-2 text-[0.9375rem] leading-snug font-medium text-ink">
          <Link
            href={`/p/${card.slug}`}
            className="after:absolute after:inset-0 focus-visible:outline-none after:focus-visible:rounded-lg after:focus-visible:ring-2 after:focus-visible:ring-ink after:focus-visible:ring-offset-2"
          >
            {card.title}
          </Link>
        </h3>
        <div className="mt-auto">
          {card.hasOptions ? <p className="text-meta text-ink-muted">From</p> : null}
          <Price amountMinor={card.priceMinor} compareAtMinor={card.compareAtMinor} />
        </div>
      </div>
    </article>
  );
}
