import {
  PROMO_STATUS_LABELS,
  PROMO_STATUSES,
  PROMO_TYPE_LABELS,
  type AdminPromoList,
  type PromoStatus,
} from '@mm/contracts';
import { EmptyState, Pagination, StatusPill, buttonVariants } from '@mm/ui/server';
import { formatPKR } from '@mm/utils';
import { Plus, Search, Tag } from 'lucide-react';
import Link from 'next/link';
import { PROMO_STATUS_TONES, promoDates } from '@/features/promotions/status';
import { adminApiOrSignIn } from '@/lib/api';
import { can, getMe } from '@/lib/me';

export const metadata = { title: 'Promo codes' };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const fieldClass =
  'h-10 min-w-0 rounded-md border border-line-input bg-surface px-2 text-small text-ink focus:border-ink focus:outline-none sm:px-3';

const usage = (used: number, max: number | null) => (max === null ? `${used}` : `${used} / ${max}`);

/** Promo codes (docs/PLAN.md §5.6): status, usage and dates at a glance. */
export default async function PromoCodesPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = await searchParams;
  const params = new URLSearchParams();
  const status =
    typeof raw.status === 'string' && PROMO_STATUSES.includes(raw.status as PromoStatus)
      ? (raw.status as PromoStatus)
      : null;
  if (status) params.set('status', status);
  if (typeof raw.q === 'string' && raw.q.trim()) params.set('q', raw.q.trim().slice(0, 40));
  if (typeof raw.page === 'string' && /^\d{1,4}$/.test(raw.page)) params.set('page', raw.page);
  const [me, list] = await Promise.all([
    getMe(),
    adminApiOrSignIn<AdminPromoList>(`/v1/admin/promo-codes?${params.toString()}`),
  ]);
  const filtered = params.has('status') || params.has('q');
  const pageHref = (page: number) => {
    const next = new URLSearchParams(params);
    next.set('page', String(page));
    return `/promo-codes?${next.toString()}`;
  };

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-h1 font-semibold text-ink">Promo codes</h1>
          <p className="mt-1 text-small text-ink-muted">
            One code per order. Cancelled orders give their use back.
          </p>
        </div>
        {can(me, 'promo:write') ? (
          <Link href="/promo-codes/new" className={buttonVariants({})}>
            <Plus aria-hidden className="size-5" /> New code
          </Link>
        ) : null}
      </div>

      <form
        method="get"
        role="search"
        aria-label="Filter promo codes"
        className="grid grid-cols-2 gap-2 rounded-lg border border-line bg-surface p-3 sm:grid-cols-[2fr_1fr_auto] sm:gap-3"
      >
        <label className="col-span-2 flex flex-col gap-1 text-meta font-medium text-ink-muted sm:col-span-1">
          Search
          <input
            name="q"
            type="search"
            defaultValue={params.get('q') ?? ''}
            placeholder="Code"
            className={fieldClass}
          />
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-meta font-medium text-ink-muted">
          Status
          <select name="status" defaultValue={status ?? ''} className={fieldClass}>
            <option value="">Any</option>
            {PROMO_STATUSES.map((key) => (
              <option key={key} value={key}>
                {PROMO_STATUS_LABELS[key]}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-end gap-2">
          <button type="submit" className={buttonVariants({ size: 'sm', className: 'h-10' })}>
            <Search aria-hidden className="size-4" /> Filter
          </button>
          {filtered ? (
            <Link
              href="/promo-codes"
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
            illustration={<Tag aria-hidden className="size-10 text-ink-subtle" />}
            title={filtered ? 'No codes match' : 'No promo codes yet'}
            description={
              filtered
                ? 'Try another search or status.'
                : 'Create a code for a sale, a newsletter or a first order.'
            }
          />
        </div>
      ) : (
        <>
          {/* Phones: cards, never a squeezed table. */}
          <ul className="flex flex-col gap-3 md:hidden">
            {list.data.map((promo) => (
              <li key={promo.id}>
                <Link
                  href={`/promo-codes/${promo.id}`}
                  className="block rounded-lg border border-line bg-surface p-4 hover:border-ink"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-mono font-semibold break-all text-ink">{promo.code}</span>
                    <StatusPill tone={PROMO_STATUS_TONES[promo.status]}>
                      {PROMO_STATUS_LABELS[promo.status]}
                    </StatusPill>
                  </div>
                  <p className="mt-1 text-small text-ink">{promo.summary}</p>
                  <p className="mt-1 text-meta text-ink-muted">
                    Used {usage(promo.usedCount, promo.maxUses)} ·{' '}
                    {promoDates(promo.startsOn, promo.endsOn)}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-hidden rounded-lg border border-line bg-surface md:block">
            <table className="w-full text-left text-small">
              <thead className="border-b border-line bg-surface-muted text-meta text-ink-muted">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Code
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Discount
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Used
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Given
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Dates
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {list.data.map((promo) => (
                  <tr key={promo.id} className="align-top">
                    <td className="px-4 py-3">
                      <Link
                        href={`/promo-codes/${promo.id}`}
                        className="font-mono font-semibold text-ink underline-offset-4 hover:underline"
                      >
                        {promo.code}
                      </Link>
                      {promo.description ? (
                        <p className="text-meta text-ink-muted">{promo.description}</p>
                      ) : null}
                    </td>
                    <td className="max-w-sm px-4 py-3 text-ink">
                      <span className="text-meta text-ink-muted">
                        {PROMO_TYPE_LABELS[promo.type]}
                      </span>
                      <p>{promo.summary}</p>
                    </td>
                    <td className="px-4 py-3">
                      <StatusPill tone={PROMO_STATUS_TONES[promo.status]}>
                        {PROMO_STATUS_LABELS[promo.status]}
                      </StatusPill>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {usage(promo.usedCount, promo.maxUses)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatPKR(promo.discountGivenMinor)}
                    </td>
                    <td className="px-4 py-3 text-ink-muted">
                      {promoDates(promo.startsOn, promo.endsOn)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {list.meta.totalPages > 1 ? (
        <Pagination
          page={list.meta.page}
          totalPages={list.meta.totalPages}
          getHref={pageHref}
          linkComponent={Link}
        />
      ) : null}
    </div>
  );
}
