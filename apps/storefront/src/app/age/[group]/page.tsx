import { AGE_GROUPS, AGE_GROUP_LABELS, ageGroupFromSlug, type AgeGroup } from '@mm/contracts';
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
import { getListing } from '@/features/catalog/server/catalog-data';
import { site } from '@/lib/site';
import { getSite } from '@/lib/store-data';

type Props = { params: Promise<{ group: string }>; searchParams: Promise<SearchParams> };

/** The age group for a URL, sending the other spelling (little_kids) to the canonical one. */
function loadGroup(param: string) {
  const group = ageGroupFromSlug(param);
  if (!group) notFound();
  const { slug } = AGE_GROUP_LABELS[group];
  if (param !== slug) permanentRedirect(`/age/${slug}`);
  return group;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const group = loadGroup((await params).group);
  const { label, range, slug } = AGE_GROUP_LABELS[group];
  return {
    title: `${label} (${range})`,
    description: `Toys, clothes and essentials for ${label.toLowerCase()} aged ${range}, hand-picked by ${site.name}. Cash on delivery across Pakistan.`,
    alternates: { canonical: `/age/${slug}` },
  };
}

/** Shop by age (docs/PLAN.md §4.1): everything suitable for one age group, across categories. */
export default async function AgePage({ params, searchParams }: Props) {
  const group = loadGroup((await params).group);
  return (
    <Suspense fallback={<ListingSkeleton />}>
      <AgeListing group={group} searchParams={searchParams} />
    </Suspense>
  );
}

async function AgeListing({
  group,
  searchParams,
}: {
  group: AgeGroup;
  searchParams: Props['searchParams'];
}) {
  const { label, range, slug } = AGE_GROUP_LABELS[group];
  const basePath = `/age/${slug}`;
  const state = readListingState(await searchParams, { age: group });
  const [list, siteData] = await Promise.all([getListing({ age: group }, state), getSite()]);
  if (!list) notFound();
  if (list.meta.total > 0 && state.page > list.meta.totalPages) {
    redirect(listingHref(basePath, state, { page: list.meta.totalPages }));
  }

  return (
    <ListingView
      basePath={basePath}
      scope={{ age: group }}
      state={state}
      list={list}
      kicker="Shop by age"
      title={label}
      kids
      description={`For little ones aged ${range}.`}
      breadcrumb={[{ label: 'Home', href: '/' }, { label: `Shop by age: ${label}` }]}
      chips={AGE_GROUPS.filter((other) => other !== group).map((other) => ({
        label: `${AGE_GROUP_LABELS[other].label} · ${AGE_GROUP_LABELS[other].range}`,
        href: `/age/${AGE_GROUP_LABELS[other].slug}`,
      }))}
      categoryMode="filter"
      emptyTitle={`We're stocking picks for ${label.toLowerCase()}s now`}
      emptyDescription="Have a look at our categories in the meantime."
      suggestions={siteData.categories.map((top) => ({ name: top.name, href: top.href }))}
    />
  );
}
