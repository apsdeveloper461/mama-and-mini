import { palette, resolveColor } from '@mm/design-tokens';
import { Button } from '@mm/ui';
import { Baby, BookOpen, Palette, Puzzle } from 'lucide-react';
import Link from 'next/link';
import { HeartDoodle, Sparkle, StarDoodle } from '@/components/decor/doodles';
import { Reveal } from '@/components/reveal';
import { AGE_LINKS } from '@/lib/site';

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
          <div className="absolute inset-0 rounded-xl bg-surface" />
          <svg
            viewBox="0 0 400 400"
            className="absolute inset-0 size-full"
            aria-hidden
            focusable="false"
          >
            <circle cx="200" cy="215" r="120" fill={resolveColor('mini')} />
            <rect
              x="120"
              y="215"
              width="70"
              height="70"
              rx="14"
              fill={resolveColor('brand-mint')}
            />
            <rect x="200" y="215" width="70" height="70" rx="14" fill={resolveColor('brand-sun')} />
            <rect x="160" y="140" width="70" height="70" rx="14" fill={palette['rose-300']} />
            <text
              x="155"
              y="262"
              fontSize="34"
              fontWeight="700"
              fill={resolveColor('surface')}
              fontFamily="var(--font-fredoka)"
            >
              A
            </text>
            <text
              x="235"
              y="262"
              fontSize="34"
              fontWeight="700"
              fill={resolveColor('ink')}
              fontFamily="var(--font-fredoka)"
            >
              B
            </text>
            <text
              x="195"
              y="187"
              fontSize="34"
              fontWeight="700"
              fill={resolveColor('surface')}
              fontFamily="var(--font-fredoka)"
            >
              C
            </text>
          </svg>
          <Sparkle className="absolute top-10 right-12 size-10 text-brand-sun" />
          <StarDoodle className="absolute bottom-12 left-10 size-8 text-brand-mint" />
          <HeartDoodle className="absolute top-14 left-14 size-8 text-rose-300" />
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
          <div className="absolute inset-0 rounded-xl bg-surface" />
          <svg
            viewBox="0 0 400 400"
            className="absolute inset-0 size-full"
            aria-hidden
            focusable="false"
          >
            <circle cx="200" cy="200" r="130" fill={resolveColor('mama')} />
            <rect x="150" y="150" width="100" height="150" rx="40" fill={resolveColor('brand')} />
            <rect x="175" y="110" width="50" height="50" rx="12" fill={palette['rose-300']} />
            <circle cx="275" cy="270" r="36" fill={resolveColor('brand-sun')} opacity="0.9" />
            <circle cx="128" cy="280" r="26" fill={resolveColor('brand-mint')} opacity="0.85" />
          </svg>
          <Sparkle className="absolute top-12 right-14 size-9 text-brand-sun" />
          <HeartDoodle className="absolute bottom-14 left-12 size-9 text-brand" />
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
