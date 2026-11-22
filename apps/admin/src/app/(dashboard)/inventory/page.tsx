import {
  PRODUCT_STATUSES,
  PRODUCT_STATUS_LABELS,
  type InventoryItem,
  type InventoryList,
} from '@mm/contracts';
import { EmptyState, Pagination, StatusPill, buttonVariants } from '@mm/ui/server';
import { formatDateTimePK } from '@mm/utils';
import { Download, Package, Search } from 'lucide-react';
import Link from 'next/link';
import { StockActions } from '@/features/inventory/components/stock-actions';
import { adminApiOrSignIn } from '@/lib/api';
import { can, getMe } from '@/lib/me';

export const metadata = { title: 'Inventory' };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const FILTERS = ['q', 'stock', 'status', 'page'] as const;

const fieldClass =
  'h-10 min-w-0 rounded-md border border-line-input bg-surface px-2 text-small text-ink focus:border-ink focus:outline-none sm:px-3';

function StockLevel({ item }: { item: InventoryItem }) {
  const tone =
    item.stockOnHand === 0
      ? 'text-danger'
      : item.stockOnHand <= item.lowStockThreshold
        ? 'text-warning'
        : 'text-ink';
  return (
    <span className="flex flex-col">
      <span className={`text-h3 font-semibold tabular-nums ${tone}`}>{item.stockOnHand}</span>
      <span className="text-caption text-ink-muted">
        {item.stockOnHand === 0
          ? 'Out of stock'
          : item.stockOnHand <= item.lowStockThreshold
            ? `Low · alert at ${item.lowStockThreshold}`
            : `Alert at ${item.lowStockThreshold}`}
      </span>
    </span>
  );
}

function ProductCell({ item }: { item: InventoryItem }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      {item.imageUrl ? (
        // A small WebP rendition chosen by the API.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={item.imageUrl}
          alt=""
          width={40}
          height={40}
          loading="lazy"
          className="size-10 shrink-0 rounded-md bg-surface-muted object-cover"
        />
      ) : (
        <span
          aria-hidden
          className="grid size-10 shrink-0 place-items-center rounded-md bg-surface-muted text-ink-subtle"
        >
          <Package className="size-5" strokeWidth={1.5} />
        </span>
      )}
      <span className="min-w-0">
        <Link
          href={`/products/${item.productId}`}
          className="font-medium text-ink underline-offset-4 hover:underline"
        >
          {item.productTitle}
        </Link>
        <span className="block text-caption text-ink-muted">
          {item.variantTitle === 'Default' ? item.sku : `${item.variantTitle} · ${item.sku}`}
          {item.isActive ? '' : ' · turned off'}
        </span>
      </span>
    </span>
  );
}

export default async function InventoryPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = await searchParams;
  const params = new URLSearchParams();
  for (const key of FILTERS) {
    const value = raw[key];
    if (typeof value === 'string' && value) params.set(key, value);
  }
  const [me, list] = await Promise.all([
    getMe(),
    adminApiOrSignIn<InventoryList>(`/v1/admin/inventory?${params.toString()}`),
  ]);
  const canAdjust = can(me, 'inventory:adjust');
  const filtered = [...params.keys()].some((key) => key !== 'page');
  const pageHref = (page: number) => {
    const next = new URLSearchParams(params);
    next.set('page', String(page));
    return `/inventory?${next.toString()}`;
  };

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-h1 font-semibold text-ink">Inventory</h1>
          <p className="mt-1 text-small text-ink-muted">
            Every change is recorded with a reason. Lowest stock first.
          </p>
        </div>
        {/* A plain link: the browser downloads the file through this app's session. */}
        <a href="/inventory/export" className={buttonVariants({ variant: 'secondary' })} download>
          <Download aria-hidden className="size-5" /> Export CSV
        </a>
      </div>

      <form
        method="get"
        role="search"
        aria-label="Filter inventory"
        className="grid grid-cols-2 gap-2 rounded-lg border border-line bg-surface p-3 sm:gap-3 lg:grid-cols-[2fr_1fr_1fr_auto]"
      >
        <label className="col-span-2 flex flex-col gap-1 text-meta font-medium text-ink-muted lg:col-span-1">
          Search
          <input
            name="q"
            type="search"
            defaultValue={params.get('q') ?? ''}
            placeholder="Product name or SKU"
            className={fieldClass}
          />
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-meta font-medium text-ink-muted">
          Stock
          <select name="stock" defaultValue={params.get('stock') ?? ''} className={fieldClass}>
            <option value="">Any</option>
            <option value="low">Low</option>
            <option value="out">Out</option>
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-meta font-medium text-ink-muted">
          Product status
          <select name="status" defaultValue={params.get('status') ?? ''} className={fieldClass}>
            <option value="">Any</option>
            {PRODUCT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {PRODUCT_STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </label>
        <div className="col-span-2 flex items-end gap-2 lg:col-span-1">
          <button type="submit" className={buttonVariants({ size: 'sm', className: 'h-10' })}>
            <Search aria-hidden className="size-4" /> Filter
          </button>
          {filtered ? (
            <Link
              href="/inventory"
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
            illustration={<Package className="size-12 text-ink-subtle" strokeWidth={1.5} />}
            title={filtered ? 'Nothing matches these filters' : 'No stock to show yet'}
            description={
              filtered
                ? 'Try a different search or clear the filters.'
                : 'Stock appears here once products have variants.'
            }
          />
        </div>
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-lg border border-line bg-surface md:block">
            <table className="w-full text-left text-small">
              <caption className="sr-only">Stock per variant</caption>
              <thead className="border-b border-line bg-surface-muted text-meta text-ink-muted">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Product
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    On hand
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Last change
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.data.map((item) => (
                  <tr key={item.variantId} className="border-b border-line last:border-0">
                    <td className="px-4 py-3">
                      <ProductCell item={item} />
                    </td>
                    <td className="px-4 py-3">
                      <StockLevel item={item} />
                    </td>
                    <td className="px-4 py-3 text-ink-muted">
                      {item.lastMovementAt ? formatDateTimePK(new Date(item.lastMovementAt)) : '—'}
                      {item.productStatus !== 'active' ? (
                        <span className="mt-1 block">
                          <StatusPill tone="neutral">
                            {PRODUCT_STATUS_LABELS[item.productStatus]}
                          </StatusPill>
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <StockActions item={item} canAdjust={canAdjust} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="flex flex-col gap-3 md:hidden">
            {list.data.map((item) => (
              <li
                key={item.variantId}
                className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <ProductCell item={item} />
                  <StockLevel item={item} />
                </div>
                <StockActions item={item} canAdjust={canAdjust} />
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
