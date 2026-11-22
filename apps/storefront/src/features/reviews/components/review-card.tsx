import type { StoreReview } from '@mm/contracts';
import { cn } from '@mm/ui/server';
import { formatDatePK } from '@mm/utils';
import { BadgeCheck, Star } from 'lucide-react';

/** Five stars for one rating, read out as "Rated 4 out of 5". */
export function Stars({ rating, className }: { rating: number; className?: string }) {
  return (
    <span
      className={cn('inline-flex', className)}
      role="img"
      aria-label={`Rated ${rating} out of 5`}
    >
      {Array.from({ length: 5 }, (_, index) => (
        <Star
          key={index}
          aria-hidden
          className={cn(
            'size-4',
            index < rating ? 'fill-brand-sun text-brand-sun' : 'text-line-strong',
          )}
        />
      ))}
    </span>
  );
}

/** One published review: stars, the words, any photos, and who wrote it (first name and city). */
export function ReviewCard({ review }: { review: StoreReview }) {
  return (
    <article className="flex flex-col gap-3 border-b border-line py-5 last:border-b-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Stars rating={review.rating} />
        {review.title ? <h3 className="text-body font-semibold text-ink">{review.title}</h3> : null}
      </div>
      <p className="text-body whitespace-pre-line text-ink">{review.body}</p>
      {review.photos.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label="Customer photos">
          {review.photos.map((photo) => (
            <li key={photo.url}>
              <a
                href={photo.srcSet[photo.srcSet.length - 1]?.url ?? photo.url}
                target="_blank"
                rel="noopener"
                className="block overflow-hidden rounded-md border border-line"
              >
                {/* Pre-sized WebP renditions, like product photos. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photo.srcSet[0]?.url ?? photo.url}
                  alt={photo.alt}
                  width={96}
                  height={96}
                  loading="lazy"
                  decoding="async"
                  className="size-24 object-cover"
                />
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-ink-muted">
        <span className="font-semibold text-ink">
          {review.displayName}
          {review.displayCity ? `, ${review.displayCity}` : ''}
        </span>
        <span className="inline-flex items-center gap-1 text-success">
          <BadgeCheck aria-hidden className="size-4" /> Verified purchase
        </span>
        {review.variantTitle ? <span>· {review.variantTitle}</span> : null}
        <span>
          · <time dateTime={review.createdAt}>{formatDatePK(review.createdAt)}</time>
        </span>
      </p>
    </article>
  );
}
