import {
  ORDER_STATUS_LABELS,
  ORDER_STATUS_TONES,
  REFUND_METHOD_LABELS,
  type AdminOrder,
  type AdminOrderEvent,
  type RefundMethod,
} from '@mm/contracts';
import { Breadcrumb, StatusPill, buttonVariants } from '@mm/ui/server';
import { formatDateTimePK, formatPKR, formatPhonePK, landmarkLine } from '@mm/utils';
import { AlertTriangle, Mail, MessageCircle, Package, Phone } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import {
  EditAddressButton,
  EditCourierButton,
  NoteForm,
  PhoneCodBlockButton,
} from '@/features/orders/components/order-edits';
import { StatusActions } from '@/features/orders/components/status-actions';
import { riskFlagLabel, waitingFor, whatsappLink } from '@/features/orders/format';
import { ApiError, adminApiOrSignIn } from '@/lib/api';
import { can, getMe } from '@/lib/me';

type Props = { params: Promise<{ number: string }> };

const ORDER_NUMBER = /^MM-\d{4,10}$/i;

async function loadOrder(number: string): Promise<AdminOrder> {
  if (!ORDER_NUMBER.test(number)) notFound();
  try {
    return await adminApiOrSignIn<AdminOrder>(
      `/v1/admin/orders/${encodeURIComponent(number.toUpperCase())}`,
    );
  } catch (error) {
    if (error instanceof ApiError && error.problem.status === 404) notFound();
    throw error;
  }
}

export async function generateMetadata({ params }: Props) {
  return { title: `Order ${(await params).number.toUpperCase()}` };
}

function Card({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-lg border border-line bg-surface p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-small font-semibold tracking-wide text-ink-muted uppercase">{title}</h2>
        {action}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Money({ label, minor, strong }: { label: string; minor: number; strong?: boolean }) {
  return (
    <div
      className={`flex justify-between gap-4 ${strong ? 'font-semibold text-ink' : 'text-ink-muted'}`}
    >
      <dt>{label}</dt>
      <dd className="tabular-nums">{formatPKR(minor)}</dd>
    </div>
  );
}

function describe(event: AdminOrderEvent): { title: string; detail?: ReactNode; tone?: 'danger' } {
  const meta = event.metadata as Record<string, unknown>;
  const label = (status: AdminOrderEvent['toStatus']) =>
    status ? ORDER_STATUS_LABELS[status] : 'unknown';
  switch (event.type) {
    case 'created':
      return { title: 'Order placed' };
    case 'status_changed': {
      const lines: ReactNode[] = [];
      if (typeof meta.courierName === 'string') {
        lines.push(`${meta.courierName} · ${String(meta.trackingNumber ?? '')}`);
      }
      const refund = meta.refund as
        { method: RefundMethod; reference: string; amountMinor: number } | undefined;
      if (refund) {
        lines.push(
          `${formatPKR(refund.amountMinor)} by ${REFUND_METHOD_LABELS[refund.method]} · ref ${refund.reference}`,
        );
      }
      return {
        title: `${label(event.fromStatus)} → ${label(event.toStatus)}`,
        detail: lines.length > 0 ? lines.map((line, i) => <p key={i}>{line}</p>) : undefined,
      };
    }
    case 'correction':
      return { title: `Status corrected: ${label(event.fromStatus)} → ${label(event.toStatus)}` };
    case 'note_added':
      return { title: 'Note' };
    case 'address_changed': {
      const before = meta.before as { city?: string; area?: string } | undefined;
      const after = meta.after as { city?: string; area?: string } | undefined;
      return {
        title: 'Address changed',
        detail:
          before && after ? (
            <p>
              {before.area}, {before.city} → {after.area}, {after.city}
            </p>
          ) : undefined,
      };
    }
    case 'email_sent':
      return { title: `Customer emailed: ${String(meta.subject ?? 'order update')}` };
    case 'email_failed':
      return {
        title: 'Email could not be sent',
        detail: typeof meta.reason === 'string' ? <p>{meta.reason}</p> : undefined,
        tone: 'danger',
      };
    case 'email_bounced':
      return { title: 'Email bounced', tone: 'danger' };
    default:
      return { title: 'Email queued' };
  }
}

function Timeline({ events }: { events: AdminOrderEvent[] }) {
  // "Queued" is noise once the email was sent or failed; the outcome is what matters.
  const shown = events.filter((event) => event.type !== 'email_queued');
  return (
    <ol className="flex flex-col">
      {shown.map((event, index) => {
        const { title, detail, tone } = describe(event);
        return (
          <li key={event.id} className="relative flex gap-3 pb-5 last:pb-0">
            {index < shown.length - 1 ? (
              <span aria-hidden className="absolute top-4 left-[5px] h-full w-px bg-line" />
            ) : null}
            <span
              aria-hidden
              className={`relative mt-1.5 size-[11px] shrink-0 rounded-full border-2 ${
                tone === 'danger'
                  ? 'border-danger bg-danger-bg'
                  : event.type === 'status_changed' || event.type === 'created'
                    ? 'border-action bg-surface'
                    : 'border-line-strong bg-surface'
              }`}
            />
            <div className="min-w-0 flex-1 text-small">
              <p className={`font-medium ${tone === 'danger' ? 'text-danger' : 'text-ink'}`}>
                {title}
              </p>
              <p className="text-caption text-ink-muted">
                {event.actorDisplay} · {formatDateTimePK(new Date(event.createdAt))}
              </p>
              {detail ? <div className="mt-1 text-ink-muted">{detail}</div> : null}
              {event.internalNote ? (
                <p className="mt-1.5 rounded-md bg-surface-muted px-3 py-2 whitespace-pre-line text-ink">
                  {event.internalNote}
                </p>
              ) : null}
              {event.customerMessage ? (
                <p className="mt-1.5 rounded-md border border-line px-3 py-2 text-ink">
                  <span className="text-caption text-ink-muted">Message to customer: </span>
                  {event.customerMessage}
                </p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export default async function OrderPage({ params }: Props) {
  const { number } = await params;
  const [me, order] = await Promise.all([getMe(), loadOrder(number)]);
  const a = order.address;
  const canEdit = can(me, 'order:edit');
  const waiting = order.status === 'pending_confirmation';
  const greeting = `Assalam o Alaikum ${order.customer.name.split(' ')[0]}, this is Mama & Mini about your order ${order.orderNumber}.`;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <Breadcrumb
        linkComponent={Link}
        items={[{ label: 'Orders', href: '/orders' }, { label: order.orderNumber }]}
      />
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-h1 font-semibold text-ink">{order.orderNumber}</h1>
            <StatusPill tone={ORDER_STATUS_TONES[order.status]}>
              {ORDER_STATUS_LABELS[order.status]}
            </StatusPill>
          </div>
          <p className="mt-1 text-small text-ink-muted">
            Placed {formatDateTimePK(new Date(order.placedAt))}
            {waiting ? ` · waiting ${waitingFor(order.placedAt)}` : ''} · Cash on delivery
            {order.paymentStatus === 'collected' ? ' · collected' : ''}
            {order.paymentStatus === 'refunded' ? ' · refunded' : ''}
            {order.paymentStatus === 'partially_refunded' ? ' · partly refunded' : ''}
          </p>
          {order.riskFlags.length > 0 ? (
            <p className="mt-2 flex flex-wrap items-center gap-1.5">
              <AlertTriangle aria-hidden className="size-4 text-warning" />
              {order.riskFlags.map((flag) => (
                <span
                  key={flag}
                  className="rounded-full bg-warning-bg px-2 py-0.5 text-caption font-medium text-warning"
                >
                  {riskFlagLabel(flag)}
                </span>
              ))}
            </p>
          ) : null}
        </div>
      </header>

      <div className="grid gap-5 lg:grid-cols-[1fr_22rem]">
        <div className="flex flex-col gap-5">
          {can(me, 'order:update_status') || can(me, 'order:correct') ? (
            <Card title="Next step">
              <StatusActions
                // Fresh dialog state after each change.
                key={order.version}
                order={order}
                canCorrect={can(me, 'order:correct')}
              />
              {order.returnWindowEndsAt ? (
                <p className="mt-3 text-meta text-ink-muted">
                  Return window open until {formatDateTimePK(new Date(order.returnWindowEndsAt))}.
                </p>
              ) : null}
            </Card>
          ) : null}

          <Card title={`Items (${order.items.reduce((sum, item) => sum + item.quantity, 0)})`}>
            <ul className="divide-y divide-line">
              {order.items.map((item) => (
                <li key={item.id} className="flex items-center gap-3 py-3 first:pt-0">
                  {item.imageUrl ? (
                    // A small WebP rendition chosen by the API.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.imageUrl}
                      alt=""
                      width={48}
                      height={48}
                      className="size-12 shrink-0 rounded-md bg-surface-muted object-cover"
                    />
                  ) : (
                    <span
                      aria-hidden
                      className="grid size-12 shrink-0 place-items-center rounded-md bg-surface-muted text-ink-subtle"
                    >
                      <Package className="size-5" strokeWidth={1.5} />
                    </span>
                  )}
                  <div className="min-w-0 flex-1 text-small">
                    {item.productId ? (
                      <Link
                        href={`/products/${item.productId}`}
                        className="font-medium text-ink underline-offset-4 hover:underline"
                      >
                        {item.title}
                      </Link>
                    ) : (
                      <span className="font-medium text-ink">{item.title}</span>
                    )}
                    <p className="text-caption text-ink-muted">
                      {item.variantTitle === 'Default'
                        ? item.sku
                        : `${item.variantTitle} · ${item.sku}`}
                      {item.restockDecision === 'restock' ? ' · back in stock' : ''}
                      {item.restockDecision === 'write_off' ? ' · written off' : ''}
                    </p>
                  </div>
                  <div className="text-right text-small">
                    <p className="font-medium text-ink tabular-nums">
                      {formatPKR(item.lineTotalMinor)}
                    </p>
                    <p className="text-caption text-ink-muted">
                      {item.quantity} × {formatPKR(item.unitPriceMinor)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
            <dl className="mt-3 flex flex-col gap-1 border-t border-line pt-3 text-small">
              <Money label="Subtotal" minor={order.subtotalMinor} />
              {order.discountMinor > 0 ? (
                <Money
                  label={order.promoCode ? `Discount (${order.promoCode})` : 'Discount'}
                  minor={-order.discountMinor}
                />
              ) : null}
              <Money label="Delivery" minor={order.shippingMinor} />
              <Money label="To collect" minor={order.totalMinor} strong />
            </dl>
          </Card>

          <Card title="Timeline">
            <NoteForm orderNumber={order.orderNumber} />
            <div className="mt-5">
              <Timeline events={order.timeline} />
            </div>
          </Card>
        </div>

        <div className="flex flex-col gap-5">
          <Card title="Customer">
            <p className="font-semibold text-ink">{order.customer.name}</p>
            <p className="text-small text-ink-muted">
              {order.customer.previousOrders === 0
                ? 'First order from this number'
                : `${order.customer.previousOrders} earlier ${order.customer.previousOrders === 1 ? 'order' : 'orders'} from this number`}
              {order.customer.id ? ' · has an account' : ' · guest'}
            </p>
            <div className="mt-3 flex flex-col gap-2 text-small">
              <a
                href={`tel:${order.customer.phoneE164}`}
                className="inline-flex items-center gap-2 text-ink underline-offset-4 hover:underline"
              >
                <Phone aria-hidden className="size-4 text-ink-muted" />
                {formatPhonePK(order.customer.phoneE164)}
              </a>
              <a
                href={`mailto:${order.customer.email}`}
                className="inline-flex items-center gap-2 break-all text-ink underline-offset-4 hover:underline"
              >
                <Mail aria-hidden className="size-4 shrink-0 text-ink-muted" />
                {order.customer.email}
              </a>
            </div>
            <a
              href={whatsappLink(order.customer.phoneE164, greeting)}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({
                variant: 'whatsapp',
                size: 'sm',
                className: 'mt-4 w-full',
              })}
            >
              <MessageCircle aria-hidden className="size-4 text-success" /> WhatsApp the customer
            </a>
            {order.customer.codBlocked ? (
              <p className="mt-3 rounded-md bg-danger-bg px-3 py-2 text-small text-danger">
                Cash on delivery is blocked for this customer.
              </p>
            ) : null}
            {order.customer.id ? (
              <Link
                href={`/customers/${order.customer.id}`}
                className="mt-3 inline-block text-small text-link underline underline-offset-4"
              >
                View customer account
              </Link>
            ) : can(me, 'customer:manage') ? (
              <div className="mt-3">
                <PhoneCodBlockButton
                  key={String(order.customer.codBlocked)}
                  orderNumber={order.orderNumber}
                  blocked={order.customer.codBlocked}
                />
              </div>
            ) : null}
          </Card>

          <Card
            title="Delivery address"
            action={canEdit && order.addressEditable ? <EditAddressButton order={order} /> : null}
          >
            <address className="text-small leading-relaxed text-ink not-italic">
              {a.fullName}
              <br />
              {a.line1}
              <br />
              {a.area}
              {a.landmark ? (
                <>
                  <br />
                  {landmarkLine(a.landmark)}
                </>
              ) : null}
              <br />
              {a.city}
              {a.postalCode ? ` ${a.postalCode}` : ''}, {a.region}
              <br />
              {formatPhonePK(a.phoneE164)}
            </address>
            {order.delivery.zone ? (
              <p className="mt-2 text-caption text-ink-muted">
                {order.delivery.zone}
                {order.delivery.etaMinDays !== null
                  ? ` · ${order.delivery.etaMinDays}–${order.delivery.etaMaxDays} days`
                  : ''}
              </p>
            ) : null}
            {order.customerNote ? (
              <p className="mt-3 rounded-md bg-warning-bg px-3 py-2 text-small text-ink">
                <span className="font-semibold">Customer note: </span>
                {order.customerNote}
              </p>
            ) : null}
          </Card>

          {order.courier ? (
            <Card
              title="Courier"
              action={canEdit ? <EditCourierButton key={order.version} order={order} /> : null}
            >
              <p className="text-small text-ink">
                <span className="font-semibold">{order.courier.name}</span>
                <br />
                Tracking {order.courier.trackingNumber}
              </p>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
