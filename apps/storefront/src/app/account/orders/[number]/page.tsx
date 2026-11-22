import type { MyOrder } from '@mm/contracts';
import { Breadcrumb, buttonVariants } from '@mm/ui/server';
import { formatDateTimePK, landmarkLine } from '@mm/utils';
import { MessageCircle } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AccountShell } from '@/features/account/components/account-shell';
import { CancelOrderButton } from '@/features/account/components/cancel-order';
import { OrderItems, OrderProgress } from '@/features/checkout/components/order-view';
import { ApiError, storeApiOrSignIn } from '@/lib/api/server';
import { whatsappHref } from '@/lib/site';

export const metadata = { title: 'Order details', robots: { index: false, follow: false } };

type Props = { params: Promise<{ number: string }> };

async function load(number: string): Promise<MyOrder> {
  if (!/^MM-\d{4,10}$/i.test(number)) notFound();
  try {
    return await storeApiOrSignIn<MyOrder>(
      `/v1/me/orders/${encodeURIComponent(number.toUpperCase())}`,
    );
  } catch (error) {
    if (error instanceof ApiError && error.problem.status === 404) notFound();
    throw error;
  }
}

export default async function MyOrderPage({ params }: Props) {
  const order = await load((await params).number);
  const address = order.delivery.address;
  const help = whatsappHref(
    `Assalam-o-Alaikum! I have a question about my order ${order.orderNumber}.`,
  );

  return (
    <AccountShell
      active="/account/orders"
      title={`Order ${order.orderNumber}`}
      description={`Placed ${formatDateTimePK(new Date(order.placedAt))}`}
    >
      <Breadcrumb
        linkComponent={Link}
        items={[{ label: 'Your orders', href: '/account/orders' }, { label: order.orderNumber }]}
      />
      <div className="mt-4 grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="flex flex-col gap-6">
          <section
            aria-labelledby="progress-heading"
            className="rounded-xl border border-line bg-surface p-5"
          >
            <h2 id="progress-heading" className="text-h3 font-semibold text-ink">
              Where it is
            </h2>
            <div className="mt-4">
              <OrderProgress order={order} />
            </div>
            {order.courier ? (
              <p className="mt-4 rounded-lg bg-surface-muted p-3 text-small text-ink">
                With <strong>{order.courier.name}</strong> · tracking number{' '}
                <span className="tabular-nums">{order.courier.trackingNumber}</span>
              </p>
            ) : null}
          </section>
          <section
            aria-labelledby="items-heading"
            className="rounded-xl border border-line bg-surface p-5"
          >
            <h2 id="items-heading" className="text-h3 font-semibold text-ink">
              What you ordered
            </h2>
            <div className="mt-4">
              <OrderItems order={order} />
            </div>
          </section>
        </div>

        <div className="flex flex-col gap-6">
          {order.status === 'delivered' ? (
            <section className="rounded-xl border border-line bg-mama p-5">
              <h2 className="text-h3 font-semibold text-ink">How was it?</h2>
              <p className="mt-1 text-small text-ink">
                A short review, with a photo if you like, helps other moms choose.
              </p>
              <Link
                href="/account/reviews"
                className={buttonVariants({ variant: 'secondary', className: 'mt-3' })}
              >
                Review what you bought
              </Link>
            </section>
          ) : null}
          {address ? (
            <section
              aria-labelledby="address-heading"
              className="rounded-xl border border-line bg-surface p-5"
            >
              <h2 id="address-heading" className="text-h3 font-semibold text-ink">
                Delivering to
              </h2>
              <address className="mt-3 text-small leading-relaxed text-ink not-italic">
                {address.fullName}
                <br />
                {address.line1}
                <br />
                {address.area}
                {address.landmark ? (
                  <>
                    <br />
                    {landmarkLine(address.landmark)}
                  </>
                ) : null}
                <br />
                {order.delivery.city}
                {address.postalCode ? ` ${address.postalCode}` : ''}, {address.region}
                <br />
                {address.phone}
              </address>
            </section>
          ) : null}
          <section className="rounded-xl border border-line bg-surface p-5">
            <h2 className="text-h3 font-semibold text-ink">Need help?</h2>
            <p className="mt-1 text-small text-ink-muted">
              Questions about this order? Real people reply.
            </p>
            {help ? (
              <a
                href={help}
                target={help.startsWith('http') ? '_blank' : undefined}
                rel={help.startsWith('http') ? 'noopener noreferrer' : undefined}
                className="mt-3 inline-flex min-h-11 items-center gap-2 text-small font-semibold text-ink underline underline-offset-4"
              >
                <MessageCircle aria-hidden className="size-4 text-success" /> WhatsApp us
              </a>
            ) : null}
            {order.canCancel ? (
              <div className="mt-4 border-t border-line pt-4">
                <CancelOrderButton orderNumber={order.orderNumber} status={order.status} />
                <p className="mt-2 text-caption text-ink-muted">
                  You can cancel until we pack your order.
                </p>
              </div>
            ) : null}
          </section>
        </div>
      </div>
    </AccountShell>
  );
}
