import type { StoreOrder } from '@mm/contracts';
import { Button } from '@mm/ui';
import { Banknote, MessageCircle, PackageCheck, PhoneCall } from 'lucide-react';
import type { Metadata } from 'next';
import { landmarkLine } from '@mm/utils';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { HeartDoodle } from '@/components/decor/doodles';
import { cartOwner } from '@/features/cart/server/cart-session';
import { OrderItems, OrderProgress } from '@/features/checkout/components/order-view';
import { ApiError, storeApi } from '@/lib/api/server';
import { whatsappHref } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Order placed',
  robots: { index: false, follow: false },
};

type Props = {
  params: Promise<{ number: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function loadOrder(orderNumber: string, token: string): Promise<StoreOrder | null> {
  try {
    return await storeApi<StoreOrder>('/v1/store/orders/confirmation', {
      method: 'POST',
      body: { orderNumber, token },
      auth: false,
    });
  } catch (error) {
    if (error instanceof ApiError && [400, 404].includes(error.problem.status)) return null;
    throw error;
  }
}

/**
 * The thank-you page (docs/PLAN.md §5.4 Order confirmation): what happens next, what was ordered,
 * where it's going. Opened with the token from placing the order, so only the person who placed
 * it (or whoever they share the link with) sees the address.
 */
export default async function ConfirmationPage({ params, searchParams }: Props) {
  const [{ number }, query] = await Promise.all([params, searchParams]);
  const token = typeof query.t === 'string' ? query.t : '';
  const order = token ? await loadOrder(decodeURIComponent(number), token) : null;
  if (!order) notFound();

  const owner = await cartOwner();
  const firstName = order.customerName.split(' ')[0] ?? order.customerName;
  const address = order.delivery.address;
  const whatsapp = whatsappHref(
    `Assalam-o-Alaikum! I have a question about my order ${order.orderNumber}.`,
  );

  return (
    <div className="container-page max-w-4xl pt-8 pb-16">
      <div className="text-center">
        <HeartDoodle className="celebrate mx-auto size-14" />
        <h1 className="mt-4 font-display text-h1 font-extrabold text-ink">
          Thank you, {firstName}!
        </h1>
        <p className="mt-2 text-body text-ink">
          Order <strong className="tabular-nums">{order.orderNumber}</strong> is placed.
        </p>
      </div>

      <section
        aria-labelledby="next-steps"
        className="mt-8 rounded-lg border border-line bg-mini p-5"
      >
        <h2 id="next-steps" className="text-h3 font-semibold text-ink">
          What happens next
        </h2>
        <ol className="mt-4 grid gap-4 sm:grid-cols-3">
          <li className="flex gap-3">
            <PhoneCall aria-hidden className="mt-0.5 size-5 shrink-0 text-success" />
            <span className="text-small text-ink">
              We&apos;ll call or WhatsApp you on {address?.phone ?? 'your number'} to confirm.
            </span>
          </li>
          <li className="flex gap-3">
            <PackageCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-success" />
            <span className="text-small text-ink">
              We pack it with care and send it to {order.delivery.city}
              {order.delivery.etaMinDays !== null
                ? `, usually in ${order.delivery.etaMinDays}–${order.delivery.etaMaxDays} working days`
                : ''}
              .
            </span>
          </li>
          <li className="flex gap-3">
            <Banknote aria-hidden className="mt-0.5 size-5 shrink-0 text-success" />
            <span className="text-small text-ink">Pay in cash when it arrives at your door.</span>
          </li>
        </ol>
      </section>

      <div className="mt-8 grid gap-8 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section aria-labelledby="ordered" className="rounded-lg border border-line bg-surface p-5">
          <h2 id="ordered" className="text-h3 font-semibold text-ink">
            Your order
          </h2>
          <div className="mt-4">
            <OrderItems order={order} />
          </div>
        </section>
        <div className="flex flex-col gap-6">
          {address ? (
            <section
              aria-labelledby="deliver-to"
              className="rounded-lg border border-line bg-surface p-5"
            >
              <h2 id="deliver-to" className="text-h3 font-semibold text-ink">
                Delivering to
              </h2>
              <address className="mt-3 text-small text-ink not-italic">
                {address.fullName}
                <br />
                {address.line1}
                <br />
                {address.area}, {order.delivery.city}
                {address.postalCode ? ` ${address.postalCode}` : ''}
                <br />
                {address.region}
                {address.landmark ? (
                  <>
                    <br />
                    {landmarkLine(address.landmark)}
                  </>
                ) : null}
                <br />
                {address.phone}
              </address>
            </section>
          ) : null}
          <section
            aria-labelledby="progress"
            className="rounded-lg border border-line bg-surface p-5"
          >
            <h2 id="progress" className="text-h3 font-semibold text-ink">
              Progress
            </h2>
            <div className="mt-4">
              <OrderProgress order={order} />
            </div>
          </section>
        </div>
      </div>

      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Button asChild variant="secondary">
          <Link href={`/track?order=${encodeURIComponent(order.orderNumber)}`}>
            Track your order
          </Link>
        </Button>
        {whatsapp ? (
          <Button asChild variant="whatsapp" leadingIcon={<MessageCircle />}>
            <a
              href={whatsapp}
              target={whatsapp.startsWith('http') ? '_blank' : undefined}
              rel="noopener noreferrer"
            >
              Questions? WhatsApp us
            </a>
          </Button>
        ) : null}
        <Button asChild variant="ghost">
          <Link href="/">Keep shopping</Link>
        </Button>
      </div>

      {owner.kind === 'guest' ? (
        <p className="mt-8 text-center text-small text-ink-muted">
          Want to see your orders in one place next time?{' '}
          <Link href="/account/register" className="text-link underline underline-offset-4">
            Create an account
          </Link>
          .
        </p>
      ) : null}
    </div>
  );
}
