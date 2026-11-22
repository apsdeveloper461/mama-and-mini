import type { StoreFeaturedReviews } from '@mm/contracts';
import { BadgeCheck } from 'lucide-react';
import Link from 'next/link';
import { Stars } from '@/features/reviews/components/review-card';
import { SectionHeading } from './section-heading';

/**
 * Real photos from real customers (docs/PLAN.md §5.3 item 8). Rendered only when the API returns
 * reviews, which it does once enough approved photo reviews exist; nothing here is ever invented.
 */
export function PhotoReviews({ reviews }: { reviews: StoreFeaturedReviews['data'] }) {
  if (reviews.length === 0) return null;
  return (
    <section
      id="reviews"
      aria-labelledby="photo-reviews-heading"
      className="scroll-mt-36 py-12 lg:py-16"
    >
      <div className="container-wide">
        <SectionHeading
          id="photo-reviews-heading"
          kicker="Real customer photos"
          title="Loved in homes across Pakistan"
        />
        <ul className="no-scrollbar -mx-4 mt-6 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-4">
          {reviews.map((review) => {
            const photo = review.photos[0]!;
            return (
              <li key={review.id} className="w-[78%] shrink-0 snap-start sm:w-auto">
                <Link
                  href={`/p/${review.product.slug}#reviews`}
                  className="group flex h-full flex-col overflow-hidden rounded-xl border border-line bg-surface"
                >
                  {/* Pre-sized WebP renditions from the media pipeline. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photo.url}
                    srcSet={photo.srcSet.map((s) => `${s.url} ${s.width}w`).join(', ')}
                    sizes="(min-width: 1024px) 22vw, (min-width: 640px) 45vw, 78vw"
                    alt={photo.alt}
                    width={photo.width}
                    height={photo.height}
                    loading="lazy"
                    decoding="async"
                    className="aspect-square w-full object-cover"
                  />
                  <div className="flex flex-1 flex-col gap-2 p-4">
                    <Stars rating={review.rating} />
                    <p className="line-clamp-3 text-small text-ink">{review.body}</p>
                    <p className="mt-auto text-meta text-ink-muted">
                      <span className="font-semibold text-ink">
                        {review.displayName}
                        {review.displayCity ? `, ${review.displayCity}` : ''}
                      </span>{' '}
                      on{' '}
                      <span className="text-link group-hover:underline">
                        {review.product.title}
                      </span>
                    </p>
                    <p className="inline-flex items-center gap-1 text-meta text-success">
                      <BadgeCheck aria-hidden className="size-4" /> Verified purchase
                    </p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
