import { ProductRow } from '@/features/catalog/components/product-row';
import { CategoryMarquee } from '@/features/home/category-marquee';
import { CategoryCircles } from '@/features/home/category-circles';
import { DepartmentStories } from '@/features/home/department-stories';
import { Hero } from '@/features/home/hero';
import { HowOrderingWorks } from '@/features/home/how-ordering-works';
import { MamaCareFeature } from '@/features/home/mama-care-feature';
import { PhotoReviews } from '@/features/home/photo-reviews';
import { PromiseStatement } from '@/features/home/promise-statement';
import { ShopByAge } from '@/features/home/shop-by-age';
import { ShopByBudget } from '@/features/home/shop-by-budget';
import { ShopTheMoment } from '@/features/home/shop-the-moment';
import { TrustStrip } from '@/features/home/trust-strip';
import { WhatsAppBand } from '@/features/home/whatsapp-band';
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

  const claims = enabledTrustClaims(site.trustClaims);

  return (
    <>
      {/* Reading progress, drawn by the browser from the scroll position (no script). */}
      <div className="page-progress" aria-hidden="true" />
      <Hero />
      <TrustStrip claims={claims} />
      <CategoryMarquee categories={site.categories} />
      <CategoryCircles categories={site.categories} />
      <ProductRow {...leadRow} />
      <DepartmentStories categories={site.categories} />
      <ShopTheMoment />
      <ShopByAge />
      <MamaCareFeature />
      <ProductRow
        id="under-999-heading"
        title="Little prices, big smiles"
        kicker="Under Rs 999"
        action={{ label: 'See all deals', href: '/collections/under-rs-999' }}
        products={home.underRs999}
        className="bg-deal lg:rounded-xl"
      />
      <ShopByBudget categories={site.categories} />
      <HowOrderingWorks claims={claims.map((claim) => claim.key)} />
      <PhotoReviews reviews={featured.data} />
      <WhatsAppBand />
      <PromiseStatement />
    </>
  );
}
