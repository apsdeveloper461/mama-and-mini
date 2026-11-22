import type { MyReviews } from '@mm/contracts';
import { Breadcrumb } from '@mm/ui/server';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AccountShell } from '@/features/account/components/account-shell';
import { ReviewForm } from '@/features/reviews/components/review-form';
import { storeApiOrSignIn } from '@/lib/api/server';

export const metadata = { title: 'Write a review', robots: { index: false, follow: false } };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** One delivered item's review form; anything else goes back to the list. */
export default async function NewReviewPage({ searchParams }: Props) {
  const { item: itemParam } = await searchParams;
  const itemId = typeof itemParam === 'string' ? itemParam : '';
  const mine = await storeApiOrSignIn<MyReviews>('/v1/me/reviews');
  const item = mine.toReview.find((candidate) => candidate.orderItemId === itemId);
  if (!item || mine.remainingToday === 0) redirect('/account/reviews');

  return (
    <AccountShell
      active="/account/reviews"
      title="Write a review"
      description={`${item.title}${item.variantTitle ? ` · ${item.variantTitle}` : ''} · Order ${item.orderNumber}`}
    >
      <Breadcrumb
        linkComponent={Link}
        items={[{ label: 'Your reviews', href: '/account/reviews' }, { label: item.title }]}
      />
      <div className="mt-6">
        <ReviewForm orderItemId={item.orderItemId} title={item.title} />
      </div>
    </AccountShell>
  );
}
