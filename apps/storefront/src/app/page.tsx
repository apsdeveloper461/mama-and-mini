import { Button } from '@mm/ui';
import Link from 'next/link';
import { DoodleDivider } from '@/components/decor/doodles';
import { Reveal } from '@/components/reveal';
import { MamaCareBanner, MiniWorldBanner } from '@/features/home/audience-banners';
import { CategoryCircles } from '@/features/home/category-circles';
import { Hero } from '@/features/home/hero';
import { TrustStrip } from '@/features/home/trust-strip';
import { NAV_CATEGORIES } from '@/lib/site';
import { enabledTrustClaims } from '@/lib/trust';

/**
 * Homepage in the brand guide's order (docs/PLAN.md §5.4). Product rows (Bestsellers, Under Rs 999)
 * and photo reviews join when the catalog and reviews features land; reviews stay hidden until
 * there are enough genuine photo reviews.
 */
export default function HomePage() {
  return (
    <>
      <Hero />
      <TrustStrip claims={enabledTrustClaims()} />
      <CategoryCircles categories={NAV_CATEGORIES} />
      <MiniWorldBanner />
      <MamaCareBanner />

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
