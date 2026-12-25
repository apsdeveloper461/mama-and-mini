import type { StoreReviewPage } from '@mm/contracts';
import { Rating } from '@mm/ui/server';
import { MessageSquareHeart } from 'lucide-react';
import Link from 'next/link';
import { MoreReviews } from './more-reviews';
import { ReviewCard } from './review-card';

/**
 * The product page's reviews (docs/PLAN.md §5.4): the average and how the stars split, then the
 * newest reviews. Every review is from a delivered order; none are invented or imported.
 */
export function ProductReviews({
  productId,
  slug,
  reviews,
}: {
  productId: string;
  slug: string;
  reviews: StoreReviewPage;
}) {
  const { summary } = reviews;
  return (
    <section id="reviews" aria-labelledby="reviews-heading" className="mt-10 scroll-mt-36 lg:mt-14">
      <h2 id="reviews-heading" className="font-display text-h2 font-extrabold text-ink">
        Customer reviews
      </h2>

      {summary.count === 0 || summary.average === null ? (
        <div className="mt-4 flex items-start gap-3 rounded-xl border border-line bg-surface p-5">
          <MessageSquareHeart aria-hidden className="mt-0.5 size-6 shrink-0 text-link" />
          <div className="text-small text-ink-muted">
            <p className="font-semibold text-ink">No reviews yet</p>
            <p className="mt-1">
              Reviews come only from customers whose order was delivered. Bought this? You can
              review it from{' '}
              <Link href="/account/reviews" className="text-link underline underline-offset-4">
                your account
              </Link>
              .
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="mt-4 grid gap-6 rounded-xl border border-line bg-surface p-5 sm:grid-cols-[auto_1fr] sm:items-center sm:gap-10">
            <div className="flex flex-col gap-1">
              <p className="font-display text-display font-extrabold text-ink tabular-nums">
                {summary.average.toFixed(1)}
              </p>
              <Rating value={summary.average} size="md" />
              <p className="text-meta text-ink-muted">
                {summary.count} verified review{summary.count === 1 ? '' : 's'}
                {summary.photoCount > 0
                  ? ` · ${summary.photoCount} photo${summary.photoCount === 1 ? '' : 's'}`
                  : ''}
              </p>
            </div>
            <dl className="flex flex-col gap-1.5" aria-label="How customers rated it">
              {summary.distribution.map((total, index) => {
                const stars = 5 - index;
                const share = summary.count === 0 ? 0 : Math.round((total / summary.count) * 100);
                return (
                  <div
                    key={stars}
                    className="grid grid-cols-[3.5rem_1fr_2.5rem] items-center gap-2"
                  >
                    <dt className="text-meta text-ink">
                      {stars} star{stars === 1 ? '' : 's'}
                    </dt>
                    <dd className="contents">
                      <span
                        aria-hidden
                        className="h-2 overflow-hidden rounded-full bg-surface-muted"
                      >
                        <span
                          className="block h-full rounded-full bg-brand-sun"
                          style={{ width: `${share}%` }}
                        />
                      </span>
                      <span className="text-right text-meta text-ink-muted tabular-nums">
                        {total}
                        <span className="sr-only"> reviews</span>
                      </span>
                    </dd>
                  </div>
                );
              })}
            </dl>
          </div>

          <div className="mt-2">
            {reviews.data.map((review) => (
              <ReviewCard key={review.id} review={review} />
            ))}
            <MoreReviews productId={productId} slug={slug} totalPages={reviews.meta.totalPages} />
          </div>
        </>
      )}
    </section>
  );
}
