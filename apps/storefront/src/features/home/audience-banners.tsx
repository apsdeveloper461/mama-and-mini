import { Button } from '@mm/ui';
import { Baby, BookOpen, Palette, Puzzle } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { HeartDoodle, Sparkle, StarDoodle } from '@/components/decor/doodles';
import { Reveal } from '@/components/reveal';
import { ScrollScene } from '@/components/scroll-scene';
import { AGE_LINKS } from '@/lib/site';
import { ToyBlock } from './hero-art';

const AGE_ICONS = [Baby, Puzzle, Palette, BookOpen] as const;

/** Mini World banner with the "Who are you shopping for?" age selector (docs/PLAN.md §5.4 Home 5). */
export function MiniWorldBanner() {
  return (
    <section
      id="shop-by-age"
      aria-labelledby="mini-world-heading"
      className="bg-mini py-14 lg:py-20"
    >
      <div className="container-wide grid items-center gap-10 lg:grid-cols-2">
        <div>
          <p className="text-small font-semibold tracking-wide text-link uppercase">
            Kids &amp; baby
          </p>
          <h2
            id="mini-world-heading"
            className="mt-1 font-kids text-display font-semibold text-ink"
          >
            Mini World
          </h2>
          <p className="mt-4 max-w-md text-body text-ink-muted">
            Toys that make little ones giggle and everyday care that keeps them comfy — sorted by
            age, so the right fit is easy to find.
          </p>
          <h3 className="mt-8 font-kids text-h3 font-semibold text-ink">
            Who are you shopping for?
          </h3>
          <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {AGE_LINKS.map((age, index) => {
              const Icon = AGE_ICONS[index] ?? Baby;
              return (
                <li key={age.group}>
                  <Link
                    href={age.href}
                    className="group flex h-full flex-col items-start gap-1 rounded-lg border border-transparent bg-surface p-4 shadow-e1 transition-[border-color,transform] duration-150 hover:-translate-y-0.5 hover:border-brand-mint"
                  >
                    <Icon aria-hidden className="size-7 text-success" strokeWidth={1.6} />
                    <span className="font-kids text-body font-semibold text-ink">{age.label}</span>
                    <span className="text-meta text-ink-muted">{age.range}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <Button asChild size="lg" className="mt-8">
            <Link href="/c/mini-world">Explore Mini World</Link>
          </Button>
        </div>

        <Reveal
          variant="wipe"
          className="relative mx-auto aspect-square w-full max-w-md lg:max-w-lg"
        >
          <ScrollScene className="absolute inset-0">
            <div className="banner-art-frame">
              <Image
                src="/images/home/mini-world-play.webp"
                alt="A mother and daughter building colourful blocks together"
                fill
                sizes="(min-width: 1024px) 40vw, 90vw"
                className="banner-art-photo"
              />
              <span aria-hidden="true" className="banner-art-tint banner-art-tint--mint" />
              <ToyBlock className="banner-art-cube banner-art-cube--mint" />
              <span aria-hidden="true" className="banner-art-caption">
                Little hands, big ideas
              </span>
              <Sparkle className="banner-art-sparkle banner-art-sparkle--sun" />
              <StarDoodle className="banner-art-sparkle banner-art-sparkle--mint" />
            </div>
          </ScrollScene>
        </Reveal>
      </div>
    </section>
  );
}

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
              <ToyBlock tone="rose" className="banner-art-cube banner-art-cube--rose" />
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
