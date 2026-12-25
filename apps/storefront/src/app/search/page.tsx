import { EmptyState } from '@mm/ui/server';
import { Search } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ListingView } from '@/features/catalog/components/listing-view';
import { SearchBox } from '@/features/catalog/components/search-box';
import {
  listingHref,
  readListingState,
  type SearchParams,
} from '@/features/catalog/listing-params';
import { getListing } from '@/features/catalog/server/catalog-data';
import { getSite } from '@/lib/store-data';

type Props = { searchParams: Promise<SearchParams> };

const SCOPE = { search: true } as const;

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { q } = readListingState(await searchParams, SCOPE);
  // Search results are for people, not search engines (docs/PLAN.md §4.1).
  return { title: q ? `Search: ${q}` : 'Search', robots: { index: false, follow: true } };
}

function SearchForm({ q }: { q: string | null }) {
  return (
    <SearchBox
      id="search-page-q"
      defaultValue={q ?? ''}
      autoFocus={!q}
      withButton
      className="w-full max-w-xl"
    />
  );
}

export default async function SearchPage({ searchParams }: Props) {
  const state = readListingState(await searchParams, SCOPE);
  const siteData = await getSite();
  const categories = siteData.categories.map((top) => ({ name: top.name, href: top.href }));

  if (!state.q) {
    return (
      <div className="container-page py-12">
        <h1 className="text-center font-display text-h1 font-extrabold text-ink">
          What are you looking for?
        </h1>
        <div className="mt-6 flex justify-center">
          <SearchForm q={null} />
        </div>
        <ul className="mx-auto mt-8 flex max-w-2xl flex-wrap justify-center gap-2">
          {categories.map((category) => (
            <li key={category.href}>
              <Link
                href={category.href}
                className="inline-flex min-h-11 items-center rounded-full border border-line-strong bg-surface px-4 text-small font-medium text-ink hover:border-ink"
              >
                {category.name}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const list = await getListing(SCOPE, state);
  if (!list) notFound();
  if (list.meta.total > 0 && state.page > list.meta.totalPages) {
    redirect(listingHref('/search', state, { page: list.meta.totalPages }));
  }

  return (
    <>
      <div className="container-wide pt-6 md:hidden">
        <SearchForm q={state.q} />
      </div>
      {list.meta.total === 0 &&
      !state.category &&
      !state.price &&
      state.ages.length === 0 &&
      !state.inStock &&
      !state.onSale ? (
        <div className="container-page py-12">
          <EmptyState
            illustration={<Search className="size-12 text-ink-subtle" strokeWidth={1.5} />}
            title={`No products match “${state.q}”`}
            description="Check the spelling, try a shorter word (bottle rather than bottles), or browse a category."
            action={<SearchForm q={state.q} />}
          />
          <ul className="mx-auto flex max-w-2xl flex-wrap justify-center gap-2">
            {categories.map((category) => (
              <li key={category.href}>
                <Link
                  href={category.href}
                  className="inline-flex min-h-11 items-center rounded-full border border-line-strong bg-surface px-4 text-small font-medium text-ink hover:border-ink"
                >
                  {category.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <ListingView
          basePath="/search"
          scope={SCOPE}
          state={state}
          list={list}
          kicker="Search results"
          title={`“${state.q}”`}
          breadcrumb={[{ label: 'Home', href: '/' }, { label: 'Search' }]}
          categoryMode="filter"
          suggestions={categories}
        />
      )}
    </>
  );
}
