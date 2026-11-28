import { storeCategoryPathSchema, type StoreCategory } from '@mm/contracts';
import type { Metadata } from 'next';
import { DEPARTMENT_PHOTOS } from '@/lib/department-photos';
import { notFound, permanentRedirect, redirect } from 'next/navigation';
import { Suspense } from 'react';
import { ListingSkeleton } from '@/features/catalog/components/listing-skeleton';
import { ListingView } from '@/features/catalog/components/listing-view';
import {
  listingHref,
  readListingState,
  type SearchParams,
} from '@/features/catalog/listing-params';
import { findRedirect, getCategory, getListing } from '@/features/catalog/server/catalog-data';
import { JsonLd, breadcrumbData } from '@/lib/seo';
import { site } from '@/lib/site';
import { getSite } from '@/lib/store-data';

type Props = { params: Promise<{ slug: string[] }>; searchParams: Promise<SearchParams> };

/** The category, or a 301 to where it moved, or a 404. */
async function loadCategory(slug: string[]): Promise<StoreCategory> {
  const parsed = storeCategoryPathSchema.safeParse(slug.join('/'));
  if (!parsed.success) notFound();
  const category = await getCategory(parsed.data);
  if (category) return category;
  const movedTo = await findRedirect(`/c/${parsed.data}`);
  if (movedTo) permanentRedirect(movedTo);
  notFound();
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const category = await loadCategory((await params).slug);
  const { page } = readListingState(await searchParams, { category: category.path });
  return {
    title: category.seoTitle ?? category.name,
    description:
      category.seoDescription ??
      category.description ??
      `Shop ${category.name} at ${site.name}: cash on delivery across Pakistan.`,
    // Filtered views point search engines at the plain category (docs/PLAN.md §13 SEO).
    alternates: { canonical: `/c/${category.path}${page > 1 ? `?page=${page}` : ''}` },
  };
}

/**
 * Whether the category exists (404) or moved (301) is settled before anything is sent; only the
 * product listing streams in behind a skeleton (docs/PLAN.md §5.7).
 */
export default async function CategoryPage({ params, searchParams }: Props) {
  const category = await loadCategory((await params).slug);
  const trail = [...category.ancestors, { name: category.name, path: category.path }];
  return (
    <>
      <JsonLd
        data={breadcrumbData([
          { name: 'Home', path: '/' },
          ...trail.map((step) => ({ name: step.name, path: `/c/${step.path}` })),
        ])}
      />
      <Suspense fallback={<ListingSkeleton />}>
        <CategoryListing category={category} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function CategoryListing({
  category,
  searchParams,
}: {
  category: StoreCategory;
  searchParams: Props['searchParams'];
}) {
  const basePath = `/c/${category.path}`;
  const state = readListingState(await searchParams, { category: category.path });
  const [list, siteData] = await Promise.all([
    getListing({ category: category.path }, state),
    getSite(),
  ]);
  if (!list) notFound();
  if (list.meta.total > 0 && state.page > list.meta.totalPages) {
    redirect(listingHref(basePath, state, { page: list.meta.totalPages }));
  }

  const counts = new Map(list.facets.categories.map((facet) => [facet.path, facet.count]));

  return (
    <ListingView
      basePath={basePath}
      scope={{ category: category.path }}
      state={state}
      list={list}
      title={category.name}
      kids={category.audience === 'mini'}
      // Top departments open with their lifestyle photo.
      image={category.ancestors.length === 0 ? DEPARTMENT_PHOTOS[category.path] : undefined}
      description={category.description}
      breadcrumb={[
        { label: 'Home', href: '/' },
        ...category.ancestors.map((step) => ({ label: step.name, href: `/c/${step.path}` })),
        { label: category.name },
      ]}
      chips={category.children.map((child) => ({
        label: child.name,
        href: listingHref(`/c/${child.path}`, state, { category: null }),
        count: counts.get(child.path),
      }))}
      categoryMode="links"
      emptyTitle={`We're stocking ${category.name} now`}
      emptyDescription="New products arrive every week. Have a look at our other categories in the meantime."
      suggestions={siteData.categories
        .filter((top) => top.href !== basePath)
        .map((top) => ({ name: top.name, href: top.href }))}
    />
  );
}
