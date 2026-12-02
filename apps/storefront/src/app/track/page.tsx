import type { Metadata } from 'next';
import { TrackForm } from '@/features/checkout/components/track-form';

export const metadata: Metadata = {
  title: 'Track your order',
  robots: { index: false, follow: false },
};

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function TrackPage({ searchParams }: Props) {
  const { order } = await searchParams;
  const number =
    typeof order === 'string' && /^MM-\d{4,10}$/i.test(order) ? order.toUpperCase() : '';
  return (
    <div className="container-page max-w-3xl pt-8 pb-16">
      <h1 className="font-display text-h1 font-extrabold text-ink">Track your order</h1>
      <p className="mt-2 text-body text-ink-muted">
        Enter your order number and the mobile number you used. No account needed.
      </p>
      <div className="mt-6">
        <TrackForm initialNumber={number} />
      </div>
    </div>
  );
}
