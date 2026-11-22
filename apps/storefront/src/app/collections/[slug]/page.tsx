import type { StoreCollection } from '@mm/contracts';
import type { Metadata } from 'next';
import { notFound, permanentRedirect, redirect } from 'next/navigation';
import { Suspense } from 'react';
import { ListingSkeleton } from '@/features/catalog/components/listing-skeleton';
import { ListingView } from '@/features/catalog/components/listing-view';
import {
  listingHref,
  readListingState,
  type SearchParams,
} from '@/features/catalog/listing-params';
import { findRedirect, getCollection, getListing } from '@/features/catalog/server/catalog-data';
import { site } from '@/lib/site';
import { getSite } from '@/lib/store-data';

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<SearchParams> };

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

async function loadCollection(slug: string) {
  if (!SLUG.test(slug)) notFound();
  const collection = await getCollection(slug);
  if (collection) return collection;
  const movedTo = await findRedirect(`/collections/${slug}`);
  if (movedTo) permanentRedirect(movedTo);
  notFound();
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const collection = await loadCollection((await params).slug);
  const { page } = readListingState(await searchParams);
  return {
    title: collection.seoTitle ?? collection.title,
    description:
      collection.seoDescription ??
      collection.description ??
      `${collection.title} at ${site.name}: cash on delivery across Pakistan.`,
    alternates: {
      canonical: `/collections/${collection.slug}${page > 1 ? `?page=${page}` : ''}`,
    },
  };
}

/** Deals and campaign pages: Under Rs 999, New Arrivals, Bestsellers, Bundle Offers… */
export default async function CollectionPage({ params, searchParams }: Props) {
  // A missing collection is a real 404, decided before the listing streams in.
  const collection = await loadCollection((await params).slug);
  return (
    <Suspense fallback={<ListingSkeleton />}>
      <CollectionListing collection={collection} searchParams={searchParams} />
    </Suspense>
  );
}

async function CollectionListing({
  collection,
  searchParams,
}: {
  collection: StoreCollection;
  searchParams: Props['searchParams'];
}) {
  const basePath = `/collections/${collection.slug}`;
  const state = readListingState(await searchParams);
  const [list, siteData] = await Promise.all([
    getListing({ collection: collection.slug }, state),
    getSite(),
  ]);
  if (!list) notFound();
  if (list.meta.total > 0 && state.page > list.meta.totalPages) {
    redirect(listingHref(basePath, state, { page: list.meta.totalPages }));
  }

  return (
    <ListingView
      basePath={basePath}
      scope={{ collection: collection.slug }}
      state={state}
      list={list}
      kicker="Deals & picks"
      title={collection.title}
      description={collection.description}
      breadcrumb={[{ label: 'Home', href: '/' }, { label: collection.title }]}
      categoryMode="filter"
      emptyTitle="Fresh picks are on their way"
      emptyDescription="Nothing in this collection right now. Browse a category while we restock."
      suggestions={siteData.categories.map((top) => ({ name: top.name, href: top.href }))}
    />
  );
}
