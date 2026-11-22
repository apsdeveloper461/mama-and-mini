'use client';

import {
  STORE_SORTS,
  STORE_SORT_LABELS,
  type StoreProductList,
  type StoreSort,
} from '@mm/contracts';
import { Button, Sheet, SheetContent, SheetTrigger, cn } from '@mm/ui';
import { SlidersHorizontal } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiQuery, listingHref, type ListingScope, type ListingState } from '../listing-params';
import { countProducts } from '../server/actions';
import { FilterPanel, FilterSidebar } from './filter-panel';
import { useListingNavigation } from './listing-shell';

type Common = {
  facets: StoreProductList['facets'];
  state: ListingState;
  scope: ListingScope;
  basePath: string;
  categoryMode: 'links' | 'filter';
};

const productsLabel = (count: number) => `${count} ${count === 1 ? 'product' : 'products'}`;

/** Desktop filters: each change navigates straight away. */
export function DesktopFilters(props: Common & { className?: string }) {
  const { basePath, ...panel } = props;
  const { go, pending } = useListingNavigation();
  return (
    <FilterSidebar
      {...panel}
      pending={pending}
      onApply={(next) => go(listingHref(basePath, props.state, next))}
    />
  );
}

/**
 * Phones and tablets (docs/PLAN.md §5.4): filters open in a sheet, choices are gathered first and
 * applied together with "Show N products", where N updates as you choose.
 */
export function FilterSheet(props: Common & { total: number; activeCount: number }) {
  const { facets, state, scope, basePath, categoryMode, total, activeCount } = props;
  const { go } = useListingNavigation();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(state);
  const [count, setCount] = useState<number | null>(total);
  const draftQuery = apiQuery(scope, { ...draft, page: 1, sort: null });
  const appliedQuery = apiQuery(scope, { ...state, page: 1, sort: null });

  useEffect(() => {
    if (!open || draftQuery === appliedQuery) return;
    let current = true;
    const timer = window.setTimeout(() => {
      void countProducts(draftQuery).then((value) => {
        if (current) setCount(value);
      });
    }, 250);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [open, draftQuery, appliedQuery]);

  const shown = draftQuery === appliedQuery ? total : count;

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setDraft(state);
      }}
    >
      <SheetTrigger asChild>
        <Button variant="secondary" leadingIcon={<SlidersHorizontal />} className="lg:hidden">
          Filter{activeCount > 0 ? ` (${activeCount})` : ''}
        </Button>
      </SheetTrigger>
      <SheetContent
        side="bottom"
        title="Filter"
        className="md:inset-x-auto md:top-0 md:right-0 md:h-dvh md:max-h-none md:w-[min(420px,100vw)] md:rounded-none"
        footer={
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              onClick={() =>
                setDraft({
                  ...draft,
                  ages: [],
                  price: null,
                  inStock: false,
                  onSale: false,
                  category: null,
                })
              }
            >
              Clear
            </Button>
            <Button
              fullWidth
              size="lg"
              disabled={shown === 0}
              onClick={() => {
                setOpen(false);
                go(listingHref(basePath, state, draft));
              }}
            >
              {shown === null
                ? 'Show products'
                : shown === 0
                  ? 'No matches'
                  : `Show ${productsLabel(shown)}`}
            </Button>
          </div>
        }
      >
        <FilterPanel
          facets={facets}
          state={draft}
          onChange={setDraft}
          scope={scope}
          categoryMode={categoryMode}
          onNavigate={() => setOpen(false)}
        />
      </SheetContent>
    </Sheet>
  );
}

export function SortSelect({
  state,
  basePath,
  sort,
  className,
}: {
  state: ListingState;
  basePath: string;
  /** What the API applied and this page's default (the default never goes in the URL). */
  sort: StoreProductList['sort'];
  className?: string;
}) {
  const { go, pending } = useListingNavigation();
  const options = STORE_SORTS.filter(
    (option) => option !== 'relevance' || sort.default === 'relevance',
  );
  return (
    <label className={cn('flex items-center gap-2 text-small text-ink', className)}>
      <span className="hidden sm:inline">Sort by</span>
      <span className="sr-only sm:hidden">Sort by</span>
      <select
        value={sort.applied}
        disabled={pending}
        onChange={(event) => {
          const chosen = event.target.value as StoreSort;
          go(listingHref(basePath, state, { sort: chosen === sort.default ? null : chosen }));
        }}
        className="h-11 w-full rounded-full border border-line-input bg-surface pr-9 pl-4 text-small font-medium text-ink hover:border-ink focus:border-ink focus:outline-none sm:w-auto"
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {STORE_SORT_LABELS[option]}
          </option>
        ))}
      </select>
    </label>
  );
}
