import { CUSTOMER_ORDER_STATUS_LABELS, type OrderStatus, type StoreOrder } from '@mm/contracts';
import { cn } from '@mm/ui/server';
import { formatDateTimePK, formatPKR } from '@mm/utils';
import { Check, ImageOff } from 'lucide-react';

/** The usual journey of a cash-on-delivery order, for the progress steps. */
const JOURNEY: OrderStatus[] = [
  'pending_confirmation',
  'confirmed',
  'packed',
  'shipped',
  'delivered',
];
/** Endings that leave the usual journey: shown as they are instead of as progress. */
const OFF_JOURNEY: OrderStatus[] = [
  'cancelled',
  'delivery_failed',
  'return_requested',
  'returned',
  'refunded',
];

/** Where the order is, as steps with the time each was reached (docs/PLAN.md §5.4 Account & tracking). */
export function OrderProgress({ order }: { order: StoreOrder }) {
  const reached = new Map(order.timeline.map((step) => [step.status, step.at]));
  if (OFF_JOURNEY.includes(order.status)) {
    return (
      <p className="rounded-lg bg-surface-muted p-4 text-body font-medium text-ink">
        {CUSTOMER_ORDER_STATUS_LABELS[order.status]}
        {reached.get(order.status) ? (
          <span className="block text-small font-normal text-ink-muted">
            {formatDateTimePK(reached.get(order.status)!)}
          </span>
        ) : null}
      </p>
    );
  }
  const current = JOURNEY.indexOf(order.status);
  return (
    <ol className="flex flex-col gap-0" aria-label="Order progress">
      {JOURNEY.map((status, index) => {
        const done = index <= current;
        const at = reached.get(status);
        return (
          <li key={status} className="flex gap-3">
            <span className="flex flex-col items-center">
              <span
                className={cn(
                  'grid size-7 shrink-0 place-items-center rounded-full border-2',
                  done
                    ? 'border-success bg-success text-action-ink'
                    : 'border-line-strong bg-surface',
                )}
              >
                {done ? <Check aria-hidden className="size-4" /> : null}
              </span>
              {index < JOURNEY.length - 1 ? (
                <span
                  className={cn('w-0.5 flex-1 min-h-6', done ? 'bg-success' : 'bg-line-strong')}
                />
              ) : null}
            </span>
            <span className="pb-5">
              <span
                className={cn('block text-small font-medium', done ? 'text-ink' : 'text-ink-muted')}
              >
                {CUSTOMER_ORDER_STATUS_LABELS[status]}
                <span className="sr-only">{done ? ' (done)' : ' (not yet)'}</span>
              </span>
              {at ? (
                <span className="block text-meta text-ink-muted">{formatDateTimePK(at)}</span>
              ) : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Items and totals as ordered (prices are the ones the customer agreed to). */
export function OrderItems({ order }: { order: StoreOrder }) {
  return (
    <>
      <ul className="flex flex-col gap-3">
        {order.lines.map((line, index) => (
          <li key={`${line.title}-${index}`} className="flex gap-3">
            {line.imageUrl ? (
              // A small rendition chosen by the API.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={line.imageUrl}
                alt=""
                width={56}
                height={56}
                className="size-14 shrink-0 rounded-md bg-canvas object-cover"
              />
            ) : (
              <span
                aria-hidden
                className="grid size-14 shrink-0 place-items-center rounded-md bg-surface-muted text-ink-subtle"
              >
                <ImageOff className="size-5" strokeWidth={1.5} />
              </span>
            )}
            <div className="min-w-0 flex-1 text-small">
              <p className="font-medium text-ink">{line.title}</p>
              {line.variantTitle ? <p className="text-ink-muted">{line.variantTitle}</p> : null}
              <p className="text-ink-muted">
                {line.quantity} × {formatPKR(line.unitPriceMinor)}
              </p>
            </div>
            <span className="text-small font-medium text-ink tabular-nums">
              {formatPKR(line.lineTotalMinor)}
            </span>
          </li>
        ))}
      </ul>
      <dl className="mt-4 flex flex-col gap-2 border-t border-line pt-4 text-small">
        <div className="flex justify-between gap-4">
          <dt className="text-ink-muted">Subtotal</dt>
          <dd className="text-ink tabular-nums">{formatPKR(order.subtotalMinor)}</dd>
        </div>
        {order.discountMinor > 0 ? (
          <div className="flex justify-between gap-4">
            <dt className="text-ink-muted">
              Discount{order.promoCode ? ` (${order.promoCode})` : ''}
            </dt>
            <dd className="text-success tabular-nums">−{formatPKR(order.discountMinor)}</dd>
          </div>
        ) : null}
        <div className="flex justify-between gap-4">
          <dt className="text-ink-muted">Delivery</dt>
          <dd className="text-ink tabular-nums">
            {order.shippingMinor === 0 ? 'Free' : formatPKR(order.shippingMinor)}
          </dd>
        </div>
        <div className="flex justify-between gap-4 border-t border-line pt-2 text-body font-semibold">
          <dt className="text-ink">Total to pay on delivery</dt>
          <dd className="text-ink tabular-nums">{formatPKR(order.totalMinor)}</dd>
        </div>
      </dl>
    </>
  );
}
