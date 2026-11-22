import type { AdminCustomerList, AdminCustomerListItem } from '@mm/contracts';
import { EmptyState, Pagination, StatusPill, buttonVariants } from '@mm/ui/server';
import { formatDatePK, formatPKR } from '@mm/utils';
import { Search, Users } from 'lucide-react';
import Link from 'next/link';
import { adminApiOrSignIn } from '@/lib/api';

export const metadata = { title: 'Customers' };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const FILTERS = ['q', 'status', 'codBlocked', 'page'] as const;

const fieldClass =
  'h-10 min-w-0 rounded-md border border-line-input bg-surface px-2 text-small text-ink focus:border-ink focus:outline-none sm:px-3';

function Badges({ customer }: { customer: AdminCustomerListItem }) {
  return (
    <span className="flex flex-wrap gap-1">
      {customer.status === 'disabled' ? <StatusPill tone="neutral">Turned off</StatusPill> : null}
      {customer.codBlocked ? <StatusPill tone="danger">COD blocked</StatusPill> : null}
      {!customer.emailVerified ? <StatusPill tone="warning">Email not confirmed</StatusPill> : null}
    </span>
  );
}

export default async function CustomersPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = await searchParams;
  const params = new URLSearchParams();
  for (const key of FILTERS) {
    const value = raw[key];
    if (typeof value === 'string' && value) params.set(key, value);
  }
  const list = await adminApiOrSignIn<AdminCustomerList>(
    `/v1/admin/customers?${params.toString()}`,
  );
  const filtered = [...params.keys()].some((key) => key !== 'page');
  const pageHref = (page: number) => {
    const next = new URLSearchParams(params);
    next.set('page', String(page));
    return `/customers?${next.toString()}`;
  };

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <div>
        <h1 className="text-h1 font-semibold text-ink">Customers</h1>
        <p className="mt-1 text-small text-ink-muted">
          Shoppers with an account. Guests appear on their orders. Spent counts delivered orders
          only.
        </p>
      </div>

      <form
        method="get"
        role="search"
        aria-label="Search customers"
        className="grid grid-cols-2 gap-2 rounded-lg border border-line bg-surface p-3 sm:gap-3 lg:grid-cols-[2fr_1fr_1fr_auto]"
      >
        <label className="col-span-2 flex flex-col gap-1 text-meta font-medium text-ink-muted lg:col-span-1">
          Search
          <input
            name="q"
            type="search"
            defaultValue={params.get('q') ?? ''}
            placeholder="Name, email or phone"
            className={fieldClass}
          />
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-meta font-medium text-ink-muted">
          Account
          <select name="status" defaultValue={params.get('status') ?? ''} className={fieldClass}>
            <option value="">Any</option>
            <option value="active">Active</option>
            <option value="disabled">Turned off</option>
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-meta font-medium text-ink-muted">
          Cash on delivery
          <select
            name="codBlocked"
            defaultValue={params.get('codBlocked') ?? ''}
            className={fieldClass}
          >
            <option value="">Any</option>
            <option value="true">Blocked</option>
            <option value="false">Allowed</option>
          </select>
        </label>
        <div className="col-span-2 flex items-end gap-2 lg:col-span-1">
          <button type="submit" className={buttonVariants({ size: 'sm', className: 'h-10' })}>
            <Search aria-hidden className="size-4" /> Search
          </button>
          {filtered ? (
            <Link
              href="/customers"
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
            illustration={<Users className="size-12 text-ink-subtle" strokeWidth={1.5} />}
            title={filtered ? 'No customers match' : 'No customer accounts yet'}
            description={
              filtered
                ? 'Try part of the name, the email, or the phone number in any format.'
                : 'Customers appear here when they create an account at checkout or sign-up.'
            }
          />
        </div>
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-lg border border-line bg-surface md:block">
            <table className="w-full text-left text-small">
              <caption className="sr-only">Customers</caption>
              <thead className="border-b border-line bg-surface-muted text-meta text-ink-muted">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Customer
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Contact
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Orders
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Spent
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.data.map((customer) => (
                  <tr key={customer.id} className="border-b border-line last:border-0">
                    <td className="px-4 py-3 align-top">
                      <Link
                        href={`/customers/${customer.id}`}
                        className="font-semibold text-ink underline-offset-4 hover:underline"
                      >
                        {customer.name}
                      </Link>
                      <span className="mb-1 block text-caption text-ink-muted">
                        Joined {formatDatePK(new Date(customer.createdAt))}
                      </span>
                      <Badges customer={customer} />
                    </td>
                    <td className="px-4 py-3 align-top text-ink-muted">
                      <span className="block break-all">{customer.email}</span>
                      <span className="block">{customer.phone ?? '—'}</span>
                    </td>
                    <td className="px-4 py-3 text-right align-top">
                      <span className="block font-medium text-ink tabular-nums">
                        {customer.orderCount}
                      </span>
                      <span className="block text-caption text-ink-muted">
                        {customer.lastOrderAt
                          ? `Last ${formatDatePK(new Date(customer.lastOrderAt))}`
                          : 'No orders'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right align-top font-medium text-ink tabular-nums">
                      {formatPKR(customer.spentMinor)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="flex flex-col gap-3 md:hidden">
            {list.data.map((customer) => (
              <li key={customer.id}>
                <Link
                  href={`/customers/${customer.id}`}
                  className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-4 hover:border-ink"
                >
                  <span className="flex items-start justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block font-semibold text-ink">{customer.name}</span>
                      <span className="block truncate text-caption text-ink-muted">
                        {customer.phone ?? customer.email}
                      </span>
                    </span>
                    <span className="text-right">
                      <span className="block font-semibold text-ink tabular-nums">
                        {formatPKR(customer.spentMinor)}
                      </span>
                      <span className="block text-caption text-ink-muted">
                        {customer.orderCount} {customer.orderCount === 1 ? 'order' : 'orders'}
                      </span>
                    </span>
                  </span>
                  <Badges customer={customer} />
                </Link>
              </li>
            ))}
          </ul>

          <Pagination
            page={list.meta.page}
            totalPages={list.meta.totalPages}
            getHref={pageHref}
            linkComponent={Link}
          />
        </>
      )}
    </div>
  );
}
