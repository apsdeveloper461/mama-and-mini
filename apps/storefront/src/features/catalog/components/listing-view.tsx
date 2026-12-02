import type { StoreProductList } from '@mm/contracts';
import { Breadcrumb, EmptyState, Pagination, cn, type BreadcrumbItem } from '@mm/ui/server';
import { SearchX, X } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { HeartDoodle } from '@/components/decor/doodles';
import { RiseText } from '@/components/motion/rise-text';
import {
  activeFilters,
  clearedHref,
  listingHref,
  type ListingScope,
  type ListingState,
} from '../listing-params';
import { DesktopFilters, FilterSheet, SortSelect } from './listing-controls';
import { ListingResults, ListingShell } from './listing-shell';
import { ProductCard } from './product-card';

/** Grid card widths, so the browser picks the smallest photo that fits. */
const GRID_IMAGE_SIZES =
  '(min-width: 1440px) 280px, (min-width: 1280px) 22vw, (min-width: 768px) 30vw, 46vw';

export type ListingViewProps = {
  basePath: string;
  scope: ListingScope;
  state: ListingState;
  list: StoreProductList;
  title: string;
  kicker?: string;
  description?: ReactNode;
  breadcrumb: BreadcrumbItem[];
  /** Subcategory chips under the title (category pages). */
  chips?: Array<{ label: string; href: string; count?: number }>;
  categoryMode: 'links' | 'filter';
  /** Shown when nothing matches and no filters are applied (an empty category, a quiet search). */
  emptyTitle?: string;
  emptyDescription?: string;
  /** A few top-level categories to offer when nothing matches. */
  suggestions?: Array<{ name: string; href: string }>;
  kids?: boolean;
  /** A wide photo beside the title (the top departments). */
  image?: { src: string; alt: string };
};

const chipClass =
  'inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-line-strong bg-surface px-4 text-small font-medium whitespace-nowrap text-ink transition-colors duration-200 hover:border-ink hover:bg-ink hover:text-inverse [&:hover_span]:text-inverse';

/**
 * Category, collection, age and search pages share this layout (docs/PLAN.md §5.4 "Listing
 * pages"): breadcrumb, title and intro, subcategory chips, filters (sidebar from laptop width,
 * sheet below), sort, removable filter chips, the product grid and numbered pages.
 */
export function ListingView({
  basePath,
  scope,
  state,
  list,
  title,
  kicker,
  description,
  breadcrumb,
  chips = [],
  categoryMode,
  emptyTitle = 'Nothing here yet',
  emptyDescription = 'New products arrive every week. Have a look around in the meantime.',
  suggestions = [],
  kids = false,
  image,
}: ListingViewProps) {
  const categoryName = (path: string) =>
    list.facets.categories.find((category) => category.path === path)?.name;
  const filters = activeFilters(basePath, state, categoryName);
  const total = list.meta.total;
  const filtered = filters.length > 0;
  // Remount the filters whenever the applied state changes (drafts follow the URL).
  const stateKey = listingHref(basePath, state);
  const countLabel = total === 1 ? '1 product' : `${total.toLocaleString('en-PK')} products`;
  // A response cached (or an API deployed) before `sort` existed still renders.
  const fallbackSort = scope.search ? 'relevance' : 'featured';
  const sort = list.sort ?? { applied: state.sort ?? fallbackSort, default: fallbackSort };

  return (
    <ListingShell>
      <div className="container-wide pt-4 pb-16 lg:pt-6">
        <Breadcrumb items={breadcrumb} linkComponent={Link} />

        <header className="mt-4 grid items-center gap-6 overflow-hidden rounded-xl bg-mini p-6 sm:p-8 md:grid-cols-[minmax(0,1fr)_auto] lg:p-10">
          <div className="max-w-3xl">
            {kicker ? <p className="label-mono text-success">{kicker}</p> : null}
            <h1
              className={cn(
                'mt-1 overflow-clip pb-1 text-[clamp(2.25rem,5vw,4rem)] leading-[1.02] font-extrabold tracking-tight text-ink',
                kids ? 'font-kids' : 'font-display',
              )}
            >
              {/* Re-keyed so the letters rise again when moving between listings. */}
              <RiseText key={title} text={title} />
            </h1>
            {description ? (
              <div className="mt-3 max-w-prose text-body text-ink-muted">{description}</div>
            ) : null}
          </div>
          {image ? (
            <div className="rise-in relative hidden aspect-[16/10] w-[min(24rem,34vw)] overflow-hidden rounded-lg shadow-e3 md:block md:rotate-2">
              <Image
                src={image.src}
                alt={image.alt}
                fill
                priority
                sizes="(min-width: 1024px) 26rem, 36vw"
                className="object-cover transition-transform duration-700 ease-enter hover:scale-105"
              />
            </div>
          ) : null}
        </header>

        {chips.length > 0 ? (
          <nav aria-label="Subcategories" className="mt-5">
            <ul className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:flex-wrap sm:px-0">
              {chips.map((chip) => (
                <li key={chip.href}>
                  <Link href={chip.href} className={chipClass}>
                    {chip.label}
                    {chip.count ? (
                      <span className="text-meta text-ink-muted tabular-nums">{chip.count}</span>
                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}

        <div className="mt-6 lg:grid lg:grid-cols-[264px_minmax(0,1fr)] lg:gap-10">
          <DesktopFilters
            key={stateKey}
            facets={list.facets}
            state={state}
            scope={scope}
            basePath={basePath}
            categoryMode={categoryMode}
            className="hidden lg:sticky lg:top-24 lg:block lg:max-h-[calc(100dvh-7rem)] lg:self-start lg:overflow-y-auto lg:pr-2"
          />

          <div className="min-w-0">
            {/* Phones: Filter and Sort share a row, the count wraps below. Wider: one row. */}
            <div className="flex flex-wrap items-center gap-3 border-b border-line pb-4">
              <FilterSheet
                key={stateKey}
                facets={list.facets}
                state={state}
                scope={scope}
                basePath={basePath}
                categoryMode={categoryMode}
                total={total}
                activeCount={filters.length}
              />
              <p
                className="order-last basis-full text-small text-ink-muted sm:order-none sm:basis-auto"
                aria-live="polite"
              >
                {countLabel}
              </p>
              <SortSelect
                state={state}
                basePath={basePath}
                sort={sort}
                className="min-w-0 flex-1 sm:ml-auto sm:flex-none"
              />
            </div>

            {filtered ? (
              <div className="flex flex-wrap items-center gap-2 pt-4">
                <span className="sr-only">Filters applied:</span>
                {filters.map((filter) => (
                  <Link
                    key={filter.key}
                    href={filter.href}
                    scroll={false}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-surface-muted px-4 text-small font-medium text-ink hover:bg-line"
                  >
                    {filter.label}
                    <X aria-hidden className="size-4" />
                    <span className="sr-only">(remove)</span>
                  </Link>
                ))}
                <Link
                  href={clearedHref(basePath, state)}
                  scroll={false}
                  className="inline-flex min-h-11 items-center px-2 text-small font-semibold text-link underline underline-offset-4 hover:text-link-hover"
                >
                  Clear all
                </Link>
              </div>
            ) : null}

            <ListingResults className="pt-5">
              {list.data.length > 0 ? (
                <>
                  <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
                    {list.data.map((card, index) => (
                      <li key={card.id} className="rise-up">
                        <ProductCard
                          card={card}
                          sizes={GRID_IMAGE_SIZES}
                          priority={index < 2 && state.page === 1}
                        />
                      </li>
                    ))}
                  </ul>
                  <Pagination
                    className="mt-10"
                    page={list.meta.page}
                    totalPages={list.meta.totalPages}
                    getHref={(page) => listingHref(basePath, state, { page })}
                    linkComponent={Link}
                  />
                </>
              ) : filtered ? (
                <EmptyState
                  illustration={<SearchX className="size-12 text-ink-subtle" strokeWidth={1.5} />}
                  title="No matches for these filters"
                  description="Try removing a filter or two. Each chip above takes one away."
                  action={
                    <Link
                      href={clearedHref(basePath, state)}
                      className="inline-flex min-h-11 items-center rounded-full bg-action px-6 text-body font-semibold text-action-ink hover:bg-action-hover"
                    >
                      Clear all filters
                    </Link>
                  }
                />
              ) : (
                <EmptyState
                  illustration={<HeartDoodle className="size-14" />}
                  title={emptyTitle}
                  description={emptyDescription}
                  action={
                    suggestions.length > 0 ? (
                      <ul className="flex flex-wrap justify-center gap-2">
                        {suggestions.map((suggestion) => (
                          <li key={suggestion.href}>
                            <Link href={suggestion.href} className={chipClass}>
                              {suggestion.name}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    ) : undefined
                  }
                />
              )}
            </ListingResults>
          </div>
        </div>
      </div>
    </ListingShell>
  );
}
