import {
  CUSTOMER_ORDER_STATUS_LABELS,
  ORDER_STATUS_TONES,
  type MyOrderListItem,
} from '@mm/contracts';
import { StatusPill } from '@mm/ui/server';
import { formatDatePK, formatPKR } from '@mm/utils';
import { ChevronRight, ImageOff } from 'lucide-react';
import Link from 'next/link';

/** Orders as cards: status, date, total and a few product photos (docs/PLAN.md §5.4). */
export function OrderCards({ orders }: { orders: MyOrderListItem[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {orders.map((order) => (
        <li key={order.orderNumber}>
          <Link
            href={`/account/orders/${order.orderNumber}`}
            className="flex items-center gap-4 rounded-xl border border-line bg-surface p-4 transition-colors hover:border-ink"
          >
            <span className="flex shrink-0 -space-x-3">
              {order.thumbnails.length > 0 ? (
                order.thumbnails.map((url) => (
                  // A small WebP rendition chosen by the API.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={url}
                    src={url}
                    alt=""
                    width={48}
                    height={48}
                    loading="lazy"
                    className="size-12 rounded-md border-2 border-surface bg-surface-muted object-cover"
                  />
                ))
              ) : (
                <span className="grid size-12 place-items-center rounded-md bg-surface-muted text-ink-subtle">
                  <ImageOff aria-hidden className="size-5" />
                </span>
              )}
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-ink tabular-nums">{order.orderNumber}</span>
                <StatusPill tone={ORDER_STATUS_TONES[order.status]}>
                  {CUSTOMER_ORDER_STATUS_LABELS[order.status]}
                </StatusPill>
              </span>
              <span className="text-small text-ink-muted">
                {formatDatePK(new Date(order.placedAt))} · {order.itemCount}{' '}
                {order.itemCount === 1 ? 'item' : 'items'}
              </span>
            </span>
            <span className="font-semibold text-ink tabular-nums">
              {formatPKR(order.totalMinor)}
            </span>
            <ChevronRight aria-hidden className="size-5 shrink-0 text-ink-muted" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
