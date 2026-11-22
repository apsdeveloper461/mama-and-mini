import { Button } from '@mm/ui';
import Link from 'next/link';
import { DoodleDivider } from '@/components/decor/doodles';
import { Reveal } from '@/components/reveal';
import { ProductRow } from '@/features/catalog/components/product-row';
import { MamaCareBanner, MiniWorldBanner } from '@/features/home/audience-banners';
import { CategoryCircles } from '@/features/home/category-circles';
import { Hero } from '@/features/home/hero';
import { PhotoReviews } from '@/features/home/photo-reviews';
import { TrustStrip } from '@/features/home/trust-strip';
import { getFeaturedReviews } from '@/features/reviews/server/review-data';
import { getHome, getSite } from '@/lib/store-data';
import { enabledTrustClaims } from '@/lib/trust';

/**
 * Homepage in the brand guide's order (docs/PLAN.md §5.4). Product rows come from the catalog and
 * disappear when empty; until anything is marked Popular, New Arrivals takes the Bestsellers slot.
 * Customer photo reviews appear only once there are enough genuine, approved ones.
 */
export default async function HomePage() {
  const [site, home, featured] = await Promise.all([getSite(), getHome(), getFeaturedReviews()]);
  const leadRow =
    home.bestsellers.length > 0
      ? {
          id: 'bestsellers-heading',
          title: 'Bestsellers moms love',
          kicker: 'Bestsellers',
          action: { label: 'View all', href: '/collections/bestsellers' },
          products: home.bestsellers,
        }
      : {
          id: 'new-arrivals-heading',
          title: 'Just arrived',
          kicker: 'New arrivals',
          action: { label: 'View all', href: '/collections/new-arrivals' },
          products: home.newArrivals,
        };

  return (
    <>
      <Hero />
      <TrustStrip claims={enabledTrustClaims(site.trustClaims)} />
      <CategoryCircles categories={site.categories} />
      <ProductRow {...leadRow} />
      <MiniWorldBanner />
      <MamaCareBanner />
      <ProductRow
        id="under-999-heading"
        title="Little prices, big smiles"
        kicker="Under Rs 999"
        action={{ label: 'See all deals', href: '/collections/under-rs-999' }}
        products={home.underRs999}
        className="bg-deal lg:rounded-xl"
      />
      <PhotoReviews reviews={featured.data} />

      <section
        aria-labelledby="promise-heading"
        className="container-page py-16 text-center lg:py-24"
      >
        <Reveal>
          <DoodleDivider />
          <h2
            id="promise-heading"
            className="mx-auto mt-6 max-w-2xl font-display text-h1 font-semibold text-ink"
          >
            Moms deserve one place they can trust.
          </h2>
          <p className="mx-auto mt-5 max-w-2xl text-body text-ink-muted lg:text-[1.0625rem]">
            From toys that make little ones giggle to kitchen helpers, home décor and self-care that
            make mama&apos;s day easier, every product is hand-picked for quality and value. Because
            when Mama smiles, Mini smiles too.
          </p>
          <Button asChild variant="secondary" size="lg" className="mt-8">
            <Link href="/about">Our story</Link>
          </Button>
        </Reveal>
      </section>
    </>
  );
}
