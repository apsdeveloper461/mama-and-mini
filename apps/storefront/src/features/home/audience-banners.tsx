import { Button } from '@mm/ui';
import Image from 'next/image';
import Link from 'next/link';
import { HeartDoodle, Sparkle } from '@/components/decor/doodles';
import { Reveal } from '@/components/reveal';
import { ScrollScene } from '@/components/scroll-scene';

/** Mama Care banner on blush, mirrored layout (docs/PLAN.md §5.4 Home 6). */
export function MamaCareBanner() {
  return (
    <section aria-labelledby="mama-care-heading" className="bg-mama py-14 lg:py-20">
      <div className="container-wide grid items-center gap-10 lg:grid-cols-2">
        <Reveal
          variant="wipe"
          className="relative order-2 mx-auto aspect-square w-full max-w-md lg:order-1 lg:max-w-lg"
        >
          <ScrollScene className="absolute inset-0">
            <div className="banner-art-frame">
              <Image
                src="/images/home/mama-care-pause.webp"
                alt="A woman taking a quiet pause with tea by a bright window"
                fill
                sizes="(min-width: 1024px) 40vw, 90vw"
                className="banner-art-photo"
              />
              <span aria-hidden="true" className="banner-art-tint banner-art-tint--rose" />
              <span aria-hidden="true" className="banner-art-caption">
                A moment for you
              </span>
              <Sparkle className="banner-art-sparkle banner-art-sparkle--sun" />
              <HeartDoodle className="banner-art-sparkle banner-art-sparkle--rose" />
            </div>
          </ScrollScene>
        </Reveal>

        <div className="order-1 lg:order-2">
          <p className="text-small font-semibold tracking-wide text-accent uppercase">
            Beauty &amp; wellness
          </p>
          <h2
            id="mama-care-heading"
            className="mt-1 font-display text-display font-semibold text-ink"
          >
            Mama Care
          </h2>
          <p className="mt-4 max-w-md text-body text-ink-muted">
            A little care for you, mama — skincare, hair care, wellness and comfort for the days
            that ask a lot of you.
          </p>
          <Button asChild size="lg" className="mt-8">
            <Link href="/c/mama-care">Shop Mama Care</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
