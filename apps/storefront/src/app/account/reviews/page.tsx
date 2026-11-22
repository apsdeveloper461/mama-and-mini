import {
  REVIEW_STATUS_LABELS,
  REVIEWS_PER_DAY,
  type MyReviews,
  type ReviewStatus,
} from '@mm/contracts';
import { Alert, EmptyState, StatusPill, buttonVariants, type StatusTone } from '@mm/ui/server';
import { formatDatePK } from '@mm/utils';
import { ImageOff } from 'lucide-react';
import Link from 'next/link';
import { HeartDoodle } from '@/components/decor/doodles';
import { AccountShell } from '@/features/account/components/account-shell';
import { Stars } from '@/features/reviews/components/review-card';
import { storeApiOrSignIn } from '@/lib/api/server';

export const metadata = { title: 'Your reviews', robots: { index: false, follow: false } };

const TONES: Record<ReviewStatus, StatusTone> = {
  pending: 'info',
  approved: 'success',
  rejected: 'neutral',
};

function Thumb({ src }: { src: string | null }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      width={64}
      height={64}
      loading="lazy"
      className="size-16 shrink-0 rounded-md border border-line object-cover"
    />
  ) : (
    <span className="grid size-16 shrink-0 place-items-center rounded-md bg-surface-muted text-ink-subtle">
      <ImageOff aria-hidden className="size-6" />
    </span>
  );
}

export default async function MyReviewsPage() {
  const mine = await storeApiOrSignIn<MyReviews>('/v1/me/reviews');
  const nothing = mine.toReview.length === 0 && mine.written.length === 0;

  return (
    <AccountShell
      active="/account/reviews"
      title="Your reviews"
      description="Review what you bought once it's delivered. We check every review before it goes on the site."
    >
      {nothing ? (
        <div className="rounded-xl border border-line bg-surface">
          <EmptyState
            illustration={<HeartDoodle className="size-12" />}
            title="Nothing to review yet"
            description="Once an order is delivered, the things in it will wait for you here."
            action={
              <Link href="/account/orders" className={buttonVariants({ size: 'lg' })}>
                See your orders
              </Link>
            }
          />
        </div>
      ) : null}

      {mine.toReview.length > 0 ? (
        <section aria-labelledby="to-review-heading">
          <h2 id="to-review-heading" className="text-h3 font-semibold text-ink">
            Waiting for your review
          </h2>
          {mine.remainingToday === 0 ? (
            <Alert tone="info" className="mt-3">
              You&rsquo;ve sent {REVIEWS_PER_DAY} reviews today, thank you! You can review the rest
              tomorrow.
            </Alert>
          ) : null}
          <ul className="mt-3 flex flex-col gap-3">
            {mine.toReview.map((item) => (
              <li
                key={item.orderItemId}
                className="flex flex-wrap items-center gap-4 rounded-xl border border-line bg-surface p-4"
              >
                <Thumb src={item.imageUrl} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-ink">{item.title}</p>
                  {item.variantTitle ? (
                    <p className="text-meta text-ink-muted">{item.variantTitle}</p>
                  ) : null}
                  <p className="text-meta text-ink-muted">
                    Delivered {formatDatePK(item.deliveredAt)} · Order {item.orderNumber}
                  </p>
                </div>
                {mine.remainingToday > 0 ? (
                  <Link
                    href={`/account/reviews/new?item=${item.orderItemId}`}
                    className={buttonVariants({ variant: 'secondary' })}
                    aria-label={`Write a review of ${item.title}`}
                  >
                    Write a review
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {mine.written.length > 0 ? (
        <section
          aria-labelledby="written-heading"
          className={mine.toReview.length > 0 ? 'mt-10' : ''}
        >
          <h2 id="written-heading" className="text-h3 font-semibold text-ink">
            Reviews you&rsquo;ve written
          </h2>
          <ul className="mt-3 flex flex-col gap-3">
            {mine.written.map((review) => (
              <li key={review.id} className="rounded-xl border border-line bg-surface p-4">
                <div className="flex flex-wrap items-start gap-4">
                  <Thumb src={review.imageUrl} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-ink">
                        {review.productSlug ? (
                          <Link
                            href={`/p/${review.productSlug}${review.status === 'approved' ? '#reviews' : ''}`}
                            className="underline-offset-4 hover:underline"
                          >
                            {review.title}
                          </Link>
                        ) : (
                          review.title
                        )}
                      </p>
                      <StatusPill tone={TONES[review.status]}>
                        {REVIEW_STATUS_LABELS[review.status]}
                      </StatusPill>
                    </div>
                    <Stars rating={review.rating} className="mt-1" />
                    {review.reviewTitle ? (
                      <p className="mt-2 font-semibold text-ink">{review.reviewTitle}</p>
                    ) : null}
                    <p className="mt-1 text-small whitespace-pre-line text-ink">{review.body}</p>
                    <p className="mt-2 text-meta text-ink-muted">
                      Sent {formatDatePK(review.createdAt)}
                      {review.photoCount > 0
                        ? ` · ${review.photoCount} photo${review.photoCount === 1 ? '' : 's'}`
                        : ''}
                    </p>
                    {review.status === 'pending' ? (
                      <p className="mt-2 text-meta text-ink-muted">
                        We usually check reviews within a day or two.
                      </p>
                    ) : null}
                    {review.status === 'rejected' && review.rejectionReason ? (
                      <p className="mt-2 text-meta text-ink">
                        We couldn&rsquo;t publish this one: {review.rejectionReason}.
                      </p>
                    ) : null}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </AccountShell>
  );
}
