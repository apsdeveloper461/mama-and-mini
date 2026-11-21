import {
  PRODUCT_STATUSES,
  PRODUCT_STATUS_LABELS,
  PRODUCT_STATUS_TONES,
  type AdminCategoryList,
  type AdminProductList,
  type AdminProductListItem,
} from '@mm/contracts';
import { EmptyState, Pagination, StatusPill, buttonVariants } from '@mm/ui/server';
import { formatPKR } from '@mm/utils';
import { Package, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { adminApiOrSignIn } from '@/lib/api';
import { can, getMe } from '@/lib/me';

export const metadata = { title: 'Products' };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const FILTERS = ['q', 'status', 'categoryId', 'stock', 'page'] as const;

function priceLabel(item: AdminProductListItem): string {
  if (item.priceMinMinor === null) return '—';
  const min = formatPKR(item.priceMinMinor);
  return item.priceMaxMinor !== null && item.priceMaxMinor !== item.priceMinMinor
    ? `${min} – ${formatPKR(item.priceMaxMinor)}`
    : min;
}

function Thumbnail({ item, size }: { item: AdminProductListItem; size: number }) {
  return item.imageUrl ? (
    // Already a small WebP rendition chosen by the API.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={item.imageUrl}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      className="shrink-0 rounded-md bg-surface-muted object-cover"
      style={{ width: size, height: size }}
    />
  ) : (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-md bg-surface-muted text-ink-subtle"
      style={{ width: size, height: size }}
    >
      <Package className="size-5" strokeWidth={1.5} />
    </span>
  );
}

function StockLabel({ item }: { item: AdminProductListItem }) {
  if (item.stockTotal === 0) return <span className="font-medium text-danger">Out of stock</span>;
  return (
    <span className={item.lowStock ? 'font-medium text-warning' : 'text-ink'}>
      {item.stockTotal} in stock
      {item.lowStock ? (item.variantCount > 1 ? ' · some variants low' : ' · low') : ''}
    </span>
  );
}

const fieldClass =
  'h-10 min-w-0 rounded-md border border-line-input bg-surface px-2 text-small text-ink focus:border-ink focus:outline-none sm:px-3';

export default async function ProductsPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = await searchParams;
  const params = new URLSearchParams();
  for (const key of FILTERS) {
    const value = raw[key];
    if (typeof value === 'string' && value) params.set(key, value);
  }
  const [me, list, categories] = await Promise.all([
    getMe(),
    adminApiOrSignIn<AdminProductList>(`/v1/admin/products?${params.toString()}`),
    adminApiOrSignIn<AdminCategoryList>('/v1/admin/categories'),
  ]);
  const filtered = [...params.keys()].some((key) => key !== 'page');
  const pageHref = (page: number) => {
    const next = new URLSearchParams(params);
    next.set('page', String(page));
    return `/products?${next.toString()}`;
  };

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-h1 font-semibold text-ink">Products</h1>
          <p className="mt-1 text-small text-ink-muted">
            {list.meta.total} {list.meta.total === 1 ? 'product' : 'products'}
            {filtered ? ' match these filters' : ''}
          </p>
        </div>
        {can(me, 'product:write') ? (
          <Link href="/products/new" className={buttonVariants({})}>
            <Plus aria-hidden className="size-5" /> New product
          </Link>
        ) : null}
      </div>

      <form
        method="get"
        role="search"
        aria-label="Filter products"
        className="grid grid-cols-3 gap-2 rounded-lg border border-line bg-surface p-3 sm:gap-3 lg:grid-cols-[2fr_1fr_1.4fr_1fr_auto]"
      >
        {/* Phones: search on its own row, the three filters in one row below, then the buttons. */}
        <label className="col-span-3 flex flex-col gap-1 text-meta font-medium text-ink-muted lg:col-span-1">
          Search
          <input
            name="q"
            type="search"
            defaultValue={params.get('q') ?? ''}
            placeholder="Name or SKU"
            className={fieldClass}
          />
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-meta font-medium text-ink-muted">
          Status
          <select name="status" defaultValue={params.get('status') ?? ''} className={fieldClass}>
            <option value="">Any</option>
            {PRODUCT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {PRODUCT_STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-meta font-medium text-ink-muted">
          Category
          <select
            name="categoryId"
            defaultValue={params.get('categoryId') ?? ''}
            className={fieldClass}
          >
            <option value="">All</option>
            {categories.data.map((category) => (
              <option key={category.id} value={category.id}>
                {`${'— '.repeat(category.depth - 1)}${category.name}`}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-meta font-medium text-ink-muted">
          Stock
          <select name="stock" defaultValue={params.get('stock') ?? ''} className={fieldClass}>
            <option value="">Any</option>
            <option value="low">Low stock</option>
            <option value="out">Out of stock</option>
          </select>
        </label>
        <div className="col-span-3 flex items-end gap-2 lg:col-span-1">
          <button type="submit" className={buttonVariants({ size: 'sm', className: 'h-10' })}>
            <Search aria-hidden className="size-4" /> Filter
          </button>
          {filtered ? (
            <Link
              href="/products"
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
            title={filtered ? 'No products match these filters' : 'No products yet'}
            description={
              filtered
                ? 'Try a different search or clear the filters.'
                : 'Add products one by one, or import them from an HHC CSV export.'
            }
            action={
              filtered ? (
                <Link href="/products" className={buttonVariants({ variant: 'secondary' })}>
                  Clear filters
                </Link>
              ) : can(me, 'product:write') ? (
                <Link href="/products/new" className={buttonVariants({})}>
                  Add your first product
                </Link>
              ) : undefined
            }
          />
        </div>
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-lg border border-line bg-surface md:block">
            <table className="w-full text-left text-small">
              <caption className="sr-only">Products</caption>
              <thead className="border-b border-line bg-surface-muted text-meta text-ink-muted">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Product
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Category
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Price
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Stock
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.data.map((item) => (
                  <tr
                    key={item.id}
                    className="border-b border-line last:border-0 hover:bg-surface-muted/60"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Thumbnail item={item} size={44} />
                        <div className="min-w-0">
                          <Link
                            href={`/products/${item.id}`}
                            className="font-medium text-ink underline-offset-4 hover:underline"
                          >
                            {item.title}
                          </Link>
                          <p className="text-caption text-ink-muted">
                            {item.sku ?? 'No SKU'}
                            {item.variantCount > 1 ? ` · ${item.variantCount} variants` : ''}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-ink-muted">
                      {item.primaryCategory?.name ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {priceLabel(item)}
                      {item.onSale ? <p className="text-caption text-accent">On sale</p> : null}
                    </td>
                    <td className="px-4 py-3">
                      <StockLabel item={item} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusPill tone={PRODUCT_STATUS_TONES[item.status]}>
                        {PRODUCT_STATUS_LABELS[item.status]}
                      </StatusPill>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="flex flex-col gap-3 md:hidden">
            {list.data.map((item) => (
              <li key={item.id}>
                <Link
                  href={`/products/${item.id}`}
                  className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-4 hover:border-line-strong"
                >
                  <span className="flex items-start justify-between gap-3">
                    <span className="flex min-w-0 items-center gap-3">
                      <Thumbnail item={item} size={48} />
                      <span className="font-medium text-ink">{item.title}</span>
                    </span>
                    <StatusPill tone={PRODUCT_STATUS_TONES[item.status]}>
                      {PRODUCT_STATUS_LABELS[item.status]}
                    </StatusPill>
                  </span>
                  <span className="text-caption text-ink-muted">
                    {item.primaryCategory?.name ?? 'No category'} · {item.sku ?? 'No SKU'}
                  </span>
                  <span className="flex justify-between text-small">
                    <span className="tabular-nums">{priceLabel(item)}</span>
                    <StockLabel item={item} />
                  </span>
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
