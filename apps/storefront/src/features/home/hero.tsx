import { Button } from '@mm/ui';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { DupattaCurve } from '@/components/decor/doodles';
import { ScrollScene } from '@/components/scroll-scene';
import { site } from '@/lib/site';
import { HeroArt } from './hero-art';

/**
 * Hero (docs/PLAN.md §5.4 Home 1). Mobile: art first, then headline and a full-width CTA. Desktop:
 * 5/12 text + 7/12 art, capped at 78vh so the trust strip peeks above the fold. The headline is
 * visible on first paint (no animation gate); lines rise once and are static under reduced motion.
 */
export function Hero() {
  return (
    <section aria-labelledby="hero-heading" className="relative overflow-hidden bg-canvas">
      <div className="container-wide relative grid items-center gap-8 pt-4 pb-14 lg:min-h-[min(78vh,720px)] lg:grid-cols-12 lg:gap-12 lg:py-12">
        <div className="order-1 lg:order-2 lg:col-span-7">
          <ScrollScene className="mx-auto aspect-[4/5] w-full max-w-[34rem] overflow-hidden rounded-xl shadow-e2 sm:aspect-[5/4] lg:aspect-[4/3] lg:max-w-none">
            <HeroArt />
          </ScrollScene>
        </div>

        <div className="order-2 lg:order-1 lg:col-span-5">
          <p className="font-kids text-small font-semibold tracking-wide text-link uppercase">
            {site.descriptor}
          </p>
          <h1 id="hero-heading" className="mt-3 font-display text-display font-semibold text-ink">
            <span className="hero-line">Everything Mama loves,</span>
            <span className="hero-line">
              and everything <span className="text-brand italic">Mini</span> needs.
            </span>
          </h1>
          <p className="mt-5 max-w-md text-body text-ink-muted lg:text-[1.0625rem]">
            Hand-picked baby care, toys, home and kitchen helpers, and a little self-care for you —
            chosen the way an elder sister would choose them.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button asChild size="lg" className="w-full sm:w-auto">
              <Link href="/collections/new-arrivals">
                Shop Now
                <ArrowRight aria-hidden />
              </Link>
            </Button>
            <Button asChild size="lg" variant="secondary" className="w-full sm:w-auto">
              <Link href="#shop-by-age">Shop by age</Link>
            </Button>
          </div>
        </div>
      </div>
      <DupattaCurve className="absolute inset-x-0 bottom-0 h-8 w-full text-mini md:h-12" />
    </section>
  );
}
