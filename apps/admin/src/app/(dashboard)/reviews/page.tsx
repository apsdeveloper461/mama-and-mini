import {
  REVIEW_REJECT_REASON_LABELS,
  REVIEW_STATUSES,
  type AdminReview,
  type AdminReviewList,
  type ReviewStatus,
} from '@mm/contracts';
import { EmptyState, Pagination, cn } from '@mm/ui/server';
import { formatDatePK, formatDateTimePK } from '@mm/utils';
import { Camera, ImageOff, Star } from 'lucide-react';
import Link from 'next/link';
import { ReviewActions } from '@/features/reviews/components/review-actions';
import { adminApiOrSignIn } from '@/lib/api';

export const metadata = { title: 'Reviews' };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const TABS: Record<ReviewStatus, string> = {
  pending: 'Waiting',
  approved: 'Published',
  rejected: 'Not published',
};

function Stars({ rating }: { rating: number }) {
  return (
    <span className="inline-flex" role="img" aria-label={`${rating} out of 5 stars`}>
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

function ReviewItem({ review }: { review: AdminReview }) {
  return (
    <li className="grid gap-4 rounded-lg border border-line bg-surface p-4 md:grid-cols-[1fr_17rem]">
      <div className="min-w-0">
        <div className="flex items-start gap-3">
          {review.product.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={review.product.imageUrl}
              alt=""
              width={48}
              height={48}
              className="size-12 shrink-0 rounded-md border border-line object-cover"
            />
          ) : (
            <span className="grid size-12 shrink-0 place-items-center rounded-md bg-surface-muted text-ink-subtle">
              <ImageOff aria-hidden className="size-5" />
            </span>
          )}
          <div className="min-w-0">
            <Link
              href={`/products/${review.product.id}`}
              className="font-semibold text-ink underline-offset-4 hover:underline"
            >
              {review.product.title}
            </Link>
            <p className="text-meta text-ink-muted">
              {review.variantTitle ? `${review.variantTitle} · ` : ''}
              <Link
                href={`/orders/${review.orderNumber}`}
                className="text-link underline underline-offset-4"
              >
                {review.orderNumber}
              </Link>
              {' · '}
              {review.customer ? (
                <Link
                  href={`/customers/${review.customer.id}`}
                  className="text-link underline underline-offset-4"
                >
                  {review.customer.name}
                </Link>
              ) : (
                'Deleted account'
              )}
            </p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Stars rating={review.rating} />
          {review.title ? <span className="font-semibold text-ink">{review.title}</span> : null}
        </div>
        <p className="mt-1 text-small whitespace-pre-line text-ink">{review.body}</p>

        {review.photos.length > 0 ? (
          <ul className="mt-3 flex flex-wrap gap-2" aria-label="Customer photos">
            {review.photos.map((photo, index) => {
              const src = `/reviews/${review.id}/photos/${photo.id}`;
              return (
                <li key={photo.id}>
                  <a
                    href={src}
                    target="_blank"
                    rel="noopener"
                    className="block overflow-hidden rounded-md border border-line"
                  >
                    {/* Streamed through the admin: unpublished photos aren't public. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={src}
                      alt={`Photo ${index + 1} from ${review.displayName}`}
                      width={112}
                      height={112}
                      loading="lazy"
                      className="size-28 object-cover"
                    />
                  </a>
                </li>
              );
            })}
          </ul>
        ) : null}

        <p className="mt-3 text-meta text-ink-muted">
          Shown as <span className="font-medium text-ink">{review.displayName}</span>
          {review.displayCity ? `, ${review.displayCity}` : ''} · sent{' '}
          {formatDatePK(review.createdAt)}
          {review.photos.length > 0
            ? review.photoConsent
              ? ' · agreed to show photos'
              : ' · did not agree to show photos'
            : ''}
        </p>
      </div>

      <div className="flex flex-col gap-3 border-t border-line pt-3 md:border-t-0 md:border-l md:pt-0 md:pl-4">
        {review.status !== 'pending' && review.moderatedAt ? (
          <p className="text-meta text-ink-muted">
            {review.status === 'approved' ? 'Published' : 'Not published'}
            {review.moderatedBy ? ` by ${review.moderatedBy}` : ''},{' '}
            {formatDateTimePK(review.moderatedAt)}
            {review.rejectionReason ? (
              <>
                <br />
                Reason: {REVIEW_REJECT_REASON_LABELS[review.rejectionReason]}
              </>
            ) : null}
          </p>
        ) : null}
        <ReviewActions review={review} />
      </div>
    </li>
  );
}

/** The moderation queue (docs/PLAN.md §5.6): nothing reaches the store until someone approves it. */
export default async function ReviewsPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = await searchParams;
  const status: ReviewStatus = REVIEW_STATUSES.includes(raw.status as ReviewStatus)
    ? (raw.status as ReviewStatus)
    : 'pending';
  const page = typeof raw.page === 'string' && /^\d{1,4}$/.test(raw.page) ? raw.page : '1';
  const list = await adminApiOrSignIn<AdminReviewList>(
    `/v1/admin/reviews?status=${status}&page=${page}`,
  );

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <div>
        <h1 className="text-h1 font-semibold text-ink">Reviews</h1>
        <p className="mt-1 text-small text-ink-muted">
          Reviews come only from delivered orders. Check each one before it goes on the store:
          photos must not show children&rsquo;s faces, addresses or phone numbers unless
          that&rsquo;s clearly fine.
        </p>
      </div>

      <nav aria-label="Review status" className="no-scrollbar -mx-1 overflow-x-auto px-1">
        <ul className="flex min-w-max gap-2">
          {REVIEW_STATUSES.map((key) => {
            const active = key === status;
            return (
              <li key={key}>
                <Link
                  href={`/reviews?status=${key}`}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'inline-flex min-h-10 items-center gap-2 rounded-full border px-4 text-small font-medium',
                    active
                      ? 'border-ink bg-ink text-inverse'
                      : 'border-line-strong bg-surface text-ink hover:border-ink',
                  )}
                >
                  {TABS[key]}
                  <span
                    className={cn(
                      'rounded-full px-2 text-caption tabular-nums',
                      active ? 'bg-inverse/20' : 'bg-surface-muted',
                    )}
                  >
                    {list.counts[key]}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {list.data.length === 0 ? (
        <div className="rounded-lg border border-line bg-surface">
          <EmptyState
            illustration={<Camera aria-hidden className="size-10 text-ink-subtle" />}
            title={
              status === 'pending' ? 'Nothing waiting' : `No ${TABS[status].toLowerCase()} reviews`
            }
            description={
              status === 'pending'
                ? 'New reviews appear here after customers receive their orders.'
                : undefined
            }
          />
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {list.data.map((review) => (
            <ReviewItem key={review.id} review={review} />
          ))}
        </ul>
      )}

      {list.meta.totalPages > 1 ? (
        <Pagination
          page={list.meta.page}
          totalPages={list.meta.totalPages}
          getHref={(n) => `/reviews?status=${status}&page=${n}`}
          linkComponent={Link}
        />
      ) : null}
    </div>
  );
}
