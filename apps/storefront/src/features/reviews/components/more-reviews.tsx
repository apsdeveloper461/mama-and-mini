'use client';

import type { StoreReview } from '@mm/contracts';
import { Button } from '@mm/ui';
import { useState, useTransition } from 'react';
import { moreReviews } from '../server/review-actions';
import { ReviewCard } from './review-card';

/** Loads the next page of reviews under the first one, which the product page renders itself. */
export function MoreReviews({
  productId,
  slug,
  totalPages,
}: {
  productId: string;
  slug: string;
  totalPages: number;
}) {
  const [loaded, setLoaded] = useState<StoreReview[]>([]);
  const [page, setPage] = useState(1);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

  const load = () =>
    startTransition(async () => {
      try {
        const next = await moreReviews(productId, slug, page + 1);
        setLoaded((current) => [...current, ...next]);
        setPage(page + 1);
        setFailed(false);
      } catch {
        setFailed(true);
      }
    });

  return (
    <>
      {loaded.map((review) => (
        <ReviewCard key={review.id} review={review} />
      ))}
      {page < totalPages ? (
        <div className="flex flex-col items-start gap-2 pt-4">
          {failed ? (
            <p role="alert" className="text-small text-danger">
              We couldn&rsquo;t load more reviews. Try again.
            </p>
          ) : null}
          <Button variant="secondary" onClick={load} loading={pending}>
            Show more reviews
          </Button>
        </div>
      ) : null}
    </>
  );
}
