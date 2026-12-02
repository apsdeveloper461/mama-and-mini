import type { StoreProductCard } from '@mm/contracts';
import { ProductRow } from '@/features/catalog/components/product-row';
import { DepartmentGrid } from '@/features/home/department-grid';
import { Hero } from '@/features/home/hero';
import { HowOrderingWorks } from '@/features/home/how-ordering-works';
import { MamaCareFeature } from '@/features/home/mama-care-feature';
import { PhotoReviews } from '@/features/home/photo-reviews';
import { ShopByAge } from '@/features/home/shop-by-age';
import { ShopByBudget } from '@/features/home/shop-by-budget';
import { ShopTheMoment } from '@/features/home/shop-the-moment';
import { TrustStrip } from '@/features/home/trust-strip';
import { WhatsAppBand } from '@/features/home/whatsapp-band';
import { getFeaturedReviews } from '@/features/reviews/server/review-data';
import { getHome, getSite } from '@/lib/store-data';
import { enabledTrustClaims } from '@/lib/trust';

/**
 * Homepage, laid out like a busy, trusted marketplace: a green hero with real products, the
 * departments, then product rows broken up by shopping help. Product rows come from the catalog
 * and disappear when empty; until anything is marked Popular, New Arrivals takes the Bestsellers
 * slot. Customer photo reviews appear only once there are enough genuine, approved ones.
 */
export default async function HomePage() {
  const [site, home, featured] = await Promise.all([getSite(), getHome(), getFeaturedReviews()]);
  const hasBestsellers = home.bestsellers.length > 0;
  const claims = enabledTrustClaims(site.trustClaims);

  return (
    <>
      {/* Reading progress, drawn by the browser from the scroll position (no script). */}
      <div className="page-progress" aria-hidden="true" />
      <Hero
        products={uniqueProducts([...home.bestsellers, ...home.newArrivals, ...home.underRs999])}
        categories={site.categories}
        claims={claims.map((claim) => claim.title)}
      />
      <TrustStrip claims={claims} />
      <DepartmentGrid categories={site.categories} />
      {hasBestsellers ? (
        <ProductRow
          id="bestsellers-heading"
          title="Bestsellers moms love"
          kicker="Bestsellers"
          description="What families across Pakistan are ordering most right now."
          action={{ label: 'View all', href: '/collections/bestsellers' }}
          products={home.bestsellers}
        />
      ) : null}
      <ProductRow
        id="new-arrivals-heading"
        title="Just arrived"
        kicker="Just unboxed"
        tone="mint"
        description="Fresh picks, checked and packed for quick dispatch."
        action={{ label: 'View all new arrivals', href: '/collections/new-arrivals' }}
        products={home.newArrivals}
      />
      <div className="bg-deal">
        <ProductRow
          id="under-999-heading"
          title="Little prices, big smiles"
          kicker="Under Rs 999"
          tone="sun"
          description="Everyday helpers and little treats that don't stretch the budget."
          action={{ label: 'See all deals', href: '/collections/under-rs-999' }}
          products={home.underRs999}
        />
      </div>
      <ShopByAge />
      <ShopTheMoment />
      <MamaCareFeature />
      <ShopByBudget categories={site.categories} />
      <HowOrderingWorks claims={claims.map((claim) => claim.key)} />
      <PhotoReviews reviews={featured.data} />
      <WhatsAppBand />
    </>
  );
}

function uniqueProducts(products: StoreProductCard[]): StoreProductCard[] {
  const seen = new Set<string>();
  return products.filter((product) => !seen.has(product.id) && seen.add(product.id));
}
