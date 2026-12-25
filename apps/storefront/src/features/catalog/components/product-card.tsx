import type { StoreImage, StoreProductCard } from '@mm/contracts';
import { Badge, Price, cn, type BadgeProps } from '@mm/ui/server';
import { ArrowRight, ImageOff } from 'lucide-react';
import Link from 'next/link';

/** Card widths at each breakpoint, so the browser downloads the smallest rendition that fits. */
export const CARD_IMAGE_SIZES =
  '(min-width: 1440px) 320px, (min-width: 1024px) 24vw, (min-width: 640px) 32vw, 44vw';

type CardBadge = { label: string; tone: NonNullable<BadgeProps['tone']> };

/** At most two, most useful first (docs/PLAN.md §5.4): stock and savings before merchandising. */
export function cardBadges(card: StoreProductCard): CardBadge[] {
  const badges: CardBadge[] = [];
  if (!card.inStock) badges.push({ label: 'Out of stock', tone: 'muted' });
  if (card.discountPercent) badges.push({ label: `Save ${card.discountPercent}%`, tone: 'sale' });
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
 * Photo-first product card (docs/PLAN.md §2.1, §5.4): 1:1 photo, up to two honest badges,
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
        'group relative flex h-full flex-col rounded-lg bg-surface p-2',
        'transition-[box-shadow] duration-200 hover:shadow-e2 focus-within:shadow-e2 motion-reduce:transition-none',
        className,
      )}
    >
      <div className="product-card-media relative aspect-square overflow-hidden rounded-md bg-surface-muted">
        <ProductImage
          image={card.image}
          sizes={sizes}
          priority={priority}
          className={cn('size-full mix-blend-multiply', !card.inStock && 'opacity-70')}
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
      </div>
      <div className="flex flex-1 flex-col gap-2 px-1 pt-3 pb-1">
        <h3 className="line-clamp-2 text-[0.9375rem] leading-snug font-semibold text-ink">
          <Link
            href={`/p/${card.slug}`}
            className="after:absolute after:inset-0 focus-visible:outline-none after:focus-visible:rounded-lg after:focus-visible:ring-2 after:focus-visible:ring-ink after:focus-visible:ring-offset-2"
          >
            {card.title}
          </Link>
        </h3>
        <div className="mt-auto flex items-end justify-between gap-2">
          <div className="min-w-0">
            {card.hasOptions ? <p className="text-meta text-ink-muted">From</p> : null}
            <Price amountMinor={card.priceMinor} compareAtMinor={card.compareAtMinor} />
          </div>
          {/* Decorative: the whole card is the link. */}
          <span
            aria-hidden="true"
            className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-inverse transition-[background-color,transform] duration-200 group-hover:-rotate-45 group-hover:bg-action motion-reduce:transition-none"
          >
            <ArrowRight className="size-4" />
          </span>
        </div>
      </div>
    </article>
  );
}
