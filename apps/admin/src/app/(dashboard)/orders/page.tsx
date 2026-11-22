import {
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_TONES,
  ORDER_VIEWS,
  ORDER_VIEW_LABELS,
  type AdminOrderList,
  type AdminOrderListItem,
} from '@mm/contracts';
import { EmptyState, Pagination, StatusPill, buttonVariants, cn } from '@mm/ui/server';
import { formatDateTimePK, formatPKR, formatPhonePK } from '@mm/utils';
import { AlertTriangle, Download, Search, ShoppingBag } from 'lucide-react';
import Link from 'next/link';
import { riskFlagLabel, waitingFor } from '@/features/orders/format';
import { adminApiOrSignIn } from '@/lib/api';
import { can, getMe } from '@/lib/me';

export const metadata = { title: 'Orders' };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const FILTERS = ['view', 'status', 'q', 'page'] as const;

const fieldClass =
  'h-10 min-w-0 rounded-md border border-line-input bg-surface px-2 text-small text-ink focus:border-ink focus:outline-none sm:px-3';

function Flags({ order }: { order: AdminOrderListItem }) {
  if (order.riskFlags.length === 0 && !order.overdue) return null;
  return (
    <span className="mt-1 flex flex-wrap gap-1">
      {order.overdue ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-danger-bg px-2 py-0.5 text-caption font-semibold text-danger">
          <AlertTriangle aria-hidden className="size-3" /> Overdue
        </span>
      ) : null}
      {order.riskFlags.map((flag) => (
        <span
          key={flag}
          className="rounded-full bg-warning-bg px-2 py-0.5 text-caption font-medium text-warning"
        >
          {riskFlagLabel(flag)}
        </span>
      ))}
    </span>
  );
}

export default async function OrdersPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = await searchParams;
  const params = new URLSearchParams();
  for (const key of FILTERS) {
    const value = raw[key];
    if (typeof value === 'string' && value) params.set(key, value);
  }
  const [me, list] = await Promise.all([
    getMe(),
    adminApiOrSignIn<AdminOrderList>(`/v1/admin/orders?${params.toString()}`),
  ]);
  const view = params.get('view');
  const searching = params.has('q') || params.has('status');
  const href = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    const query = next.toString();
    return query ? `/orders?${query}` : '/orders';
  };
  const exportQuery = new URLSearchParams(params);
  exportQuery.delete('page');

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-h1 font-semibold text-ink">Orders</h1>
          <p className="mt-1 text-small text-ink-muted">
            {view
              ? 'Oldest first, so nobody waits too long.'
              : 'Every order, newest first. Pick a queue to work through it.'}
          </p>
        </div>
        {can(me, 'order:export') ? (
          // A plain link: the browser downloads the file through this app's session.
          <a
            href={`/orders/export?${exportQuery.toString()}`}
            className={buttonVariants({ variant: 'secondary' })}
            download
          >
            <Download aria-hidden className="size-5" /> Export CSV
          </a>
        ) : null}
      </div>

      <nav aria-label="Order queues" className="no-scrollbar -mx-1 overflow-x-auto px-1">
        <ul className="flex min-w-max gap-2">
          <li>
            <Link
              href="/orders"
              aria-current={!view ? 'page' : undefined}
              className={cn(
                'inline-flex min-h-10 items-center rounded-full border px-4 text-small font-medium',
                !view
                  ? 'border-ink bg-ink text-inverse'
                  : 'border-line-strong bg-surface text-ink hover:border-ink',
              )}
            >
              All orders
            </Link>
          </li>
          {ORDER_VIEWS.map((key) => {
            const active = view === key;
            const total = list.counts[key];
            return (
              <li key={key}>
                <Link
                  href={`/orders?view=${key}`}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'inline-flex min-h-10 items-center gap-2 rounded-full border px-4 text-small font-medium',
                    active
                      ? 'border-ink bg-ink text-inverse'
                      : 'border-line-strong bg-surface text-ink hover:border-ink',
                  )}
                >
                  {ORDER_VIEW_LABELS[key]}
                  <span
                    className={cn(
                      'rounded-full px-2 text-caption tabular-nums',
                      active ? 'bg-inverse/20' : 'bg-surface-muted',
                      key === 'needs_confirmation' && list.overdueCount > 0 && !active
                        ? 'bg-danger-bg text-danger'
                        : '',
                    )}
                  >
                    {total}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {list.overdueCount > 0 ? (
        <p className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger-bg px-4 py-3 text-small text-danger">
          <AlertTriangle aria-hidden className="size-5 shrink-0" />
          {list.overdueCount === 1
            ? '1 order has waited longer than the confirmation target.'
            : `${list.overdueCount} orders have waited longer than the confirmation target.`}
        </p>
      ) : null}

      <form
        method="get"
        role="search"
        aria-label="Search orders"
        className="grid grid-cols-2 gap-2 rounded-lg border border-line bg-surface p-3 sm:gap-3 lg:grid-cols-[2fr_1fr_auto]"
      >
        {view ? <input type="hidden" name="view" value={view} /> : null}
        <label className="col-span-2 flex flex-col gap-1 text-meta font-medium text-ink-muted lg:col-span-1">
          Search
          <input
            name="q"
            type="search"
            defaultValue={params.get('q') ?? ''}
            placeholder="Order number, name, phone or email"
            className={fieldClass}
          />
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-meta font-medium text-ink-muted">
          Status
          <select name="status" defaultValue={params.get('status') ?? ''} className={fieldClass}>
            <option value="">Any</option>
            {ORDER_STATUSES.map((status) => (
              <option key={status} value={status}>
                {ORDER_STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-end gap-2">
          <button type="submit" className={buttonVariants({ size: 'sm', className: 'h-10' })}>
            <Search aria-hidden className="size-4" /> Search
          </button>
          {searching ? (
            <Link
              href={href({ q: null, status: null, page: null })}
              className="inline-flex h-10 items-center px-2 text-small text-ink-muted underline underline-offset-4 hover:text-ink"
            >
              Clear
            </Link>
          ) : null}
        </div>
      </form>

      {list.data.length === 0 ? (
        <div className="rounded-lg border border-line bg-surface">
          <EmptyState
            illustration={<ShoppingBag className="size-12 text-ink-subtle" strokeWidth={1.5} />}
            title={searching ? 'No orders match' : view ? 'Nothing waiting here' : 'No orders yet'}
            description={
              searching
                ? 'Try the order number, or the phone number in any format.'
                : view
                  ? 'This queue is clear. Nice work.'
                  : 'Orders appear here as soon as customers check out.'
            }
          />
        </div>
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-lg border border-line bg-surface md:block">
            <table className="w-full text-left text-small">
              <caption className="sr-only">Orders</caption>
              <thead className="border-b border-line bg-surface-muted text-meta text-ink-muted">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Order
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Customer
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.data.map((order) => (
                  <tr
                    key={order.id}
                    className="border-b border-line last:border-0 hover:bg-surface-muted/50"
                  >
                    <td className="px-4 py-3 align-top">
                      <Link
                        href={`/orders/${order.orderNumber}`}
                        className="font-semibold text-ink underline-offset-4 hover:underline"
                      >
                        {order.orderNumber}
                      </Link>
                      <span className="block text-caption text-ink-muted">
                        {formatDateTimePK(new Date(order.placedAt))} · {waitingFor(order.placedAt)}{' '}
                        ago
                      </span>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <span className="block font-medium text-ink">{order.customerName}</span>
                      <span className="block text-caption text-ink-muted">
                        {formatPhonePK(order.phoneE164)} · {order.city}
                      </span>
                      <Flags order={order} />
                    </td>
                    <td className="px-4 py-3 align-top">
                      <StatusPill tone={ORDER_STATUS_TONES[order.status]}>
                        {ORDER_STATUS_LABELS[order.status]}
                      </StatusPill>
                    </td>
                    <td className="px-4 py-3 text-right align-top">
                      <span className="block font-semibold text-ink tabular-nums">
                        {formatPKR(order.totalMinor)}
                      </span>
                      <span className="block text-caption text-ink-muted">
                        {order.itemCount} {order.itemCount === 1 ? 'item' : 'items'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="flex flex-col gap-3 md:hidden">
            {list.data.map((order) => (
              <li key={order.id}>
                <Link
                  href={`/orders/${order.orderNumber}`}
                  className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-4 hover:border-ink"
                >
                  <span className="flex items-start justify-between gap-3">
                    <span>
                      <span className="block font-semibold text-ink">{order.orderNumber}</span>
                      <span className="block text-caption text-ink-muted">
                        {waitingFor(order.placedAt)} ago · {order.city}
                      </span>
                    </span>
                    <StatusPill tone={ORDER_STATUS_TONES[order.status]}>
                      {ORDER_STATUS_LABELS[order.status]}
                    </StatusPill>
                  </span>
                  <span className="flex items-end justify-between gap-3">
                    <span className="text-small text-ink">{order.customerName}</span>
                    <span className="font-semibold text-ink tabular-nums">
                      {formatPKR(order.totalMinor)}
                    </span>
                  </span>
                  <Flags order={order} />
                </Link>
              </li>
            ))}
          </ul>

          <Pagination
            page={list.meta.page}
            totalPages={list.meta.totalPages}
            getHref={(page) => href({ page: String(page) })}
            linkComponent={Link}
          />
        </>
      )}
    </div>
  );
}
