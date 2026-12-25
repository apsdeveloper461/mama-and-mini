import type { StoreProductCard } from '@mm/contracts';
import { Price, cn } from '@mm/ui/server';
import { ArrowRight, Sparkles } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { ProductImage } from '@/features/catalog/components/product-card';
import type { NavCategory } from '@/lib/site';

/**
 * Hero: a deep plum to raspberry band. The offer and two clear actions sit on the left; on the right,
 * columns of real products drift slowly up and down (they pause under the pointer and stand still
 * under reduced motion). The second copy in each column exists only to make the loop seamless and
 * is hidden from assistive technology and the keyboard.
 */
export function Hero({
  products,
  categories,
  claims,
}: {
  products: StoreProductCard[];
  categories: NavCategory[];
  claims: string[];
}) {
  const columns = splitIntoColumns(products, 3);
  const hasWall = columns.every((column) => column.length >= 2);

  return (
    <section
      aria-labelledby="hero-heading"
      className="hero-market relative isolate overflow-hidden"
    >
      <span aria-hidden="true" className="hero-glow" />
      <div className="container-wide grid items-center gap-10 py-12 lg:grid-cols-[1.05fr_1fr] lg:gap-12 lg:py-16">
        <div className="relative z-10 text-inverse">
          <p className="inline-flex items-center gap-2 rounded-full border border-inverse/25 bg-inverse/10 px-4 py-1.5 text-meta font-bold backdrop-blur">
            <Sparkles aria-hidden className="size-4 text-brand-sun" />
            Trusted by mothers all over Pakistan
          </p>
          <h1
            id="hero-heading"
            className="mt-6 font-display text-[clamp(2.6rem,1.4rem+4.6vw,4.75rem)] leading-[0.98] font-extrabold tracking-tight text-balance"
          >
            Everything Mama loves <span className="hero-highlight">&amp; Mini needs.</span>
          </h1>
          <p className="mt-5 max-w-lg text-body text-inverse/90 sm:text-[1.0625rem]">
            Baby care, toys, kitchen helpers and a little self-care for you, delivered to your door.
            Pay cash when it arrives.
          </p>
          <p lang="ur" dir="rtl" className="mt-2 hero-urdu max-w-lg text-small text-inverse/80">
            محبت، خیال اور روزمرہ کی خوشیاں
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/collections/bestsellers"
              className="group inline-flex h-13 items-center justify-center gap-2 rounded-full bg-brand-sun px-7 font-bold text-ink shadow-e3 transition-transform hover:-translate-y-0.5 motion-reduce:hover:translate-y-0"
            >
              Shop bestsellers
              <ArrowRight
                aria-hidden
                className="size-5 transition-transform group-hover:translate-x-1"
              />
            </Link>
            <Link
              href="/collections/new-arrivals"
              className="inline-flex h-13 items-center justify-center rounded-full border-2 border-inverse/70 px-7 font-bold text-inverse transition-colors hover:bg-inverse hover:text-ink"
            >
              New arrivals
            </Link>
          </div>

          {categories.length > 0 ? (
            <div className="mt-7 flex flex-wrap items-center gap-2">
              <span className="text-meta font-semibold text-inverse/80">Popular:</span>
              {categories.slice(0, 4).map((category) => (
                <Link
                  key={category.slug}
                  href={category.href}
                  className="inline-flex min-h-9 items-center rounded-full bg-inverse/12 px-3.5 text-meta font-semibold text-inverse transition-colors hover:bg-inverse hover:text-ink"
                >
                  {category.name}
                </Link>
              ))}
            </div>
          ) : null}

          {claims.length > 0 ? (
            <ul className="mt-7 flex flex-wrap gap-2" aria-label="Why shop with us">
              {claims.slice(0, 3).map((claim) => (
                <li
                  key={claim}
                  className="inline-flex items-center gap-2 rounded-full bg-brand-deep/40 px-3.5 py-1.5 text-meta font-semibold text-inverse"
                >
                  <span aria-hidden="true" className="size-2 rounded-full bg-brand-sun" />
                  {claim}
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        {hasWall ? (
          <div className="hero-wall relative h-[26rem] sm:h-[30rem] lg:h-[36rem]">
            <div className="grid h-full grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
              {columns.map((column, index) => (
                <div
                  key={index}
                  className={cn(
                    'hero-wall-col overflow-hidden',
                    index === 1 && 'hero-wall-col-reverse',
                    index === 2 && 'hidden sm:block',
                  )}
                >
                  <ul className="hero-wall-track flex flex-col gap-4">
                    {column.map((card) => (
                      <HeroCard key={card.id} card={card} />
                    ))}
                    {column.map((card) => (
                      <HeroCard key={`copy-${card.id}`} card={card} hidden />
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="relative aspect-[4/3] overflow-hidden rounded-xl border-4 border-inverse/30 shadow-e3 lg:aspect-[4/5]">
            <Image
              src="/images/home/hero-mother-daughter.webp"
              alt="A mother and her daughter laughing together on the sofa"
              fill
              priority
              sizes="(min-width: 1024px) 45vw, 100vw"
              className="object-cover object-[70%_30%]"
            />
          </div>
        )}
      </div>
    </section>
  );
}

function HeroCard({ card, hidden = false }: { card: StoreProductCard; hidden?: boolean }) {
  return (
    <li aria-hidden={hidden || undefined}>
      <Link
        href={`/p/${card.slug}`}
        tabIndex={hidden ? -1 : undefined}
        className="group block rounded-lg bg-surface p-2 shadow-e3 transition-transform duration-300 hover:-translate-y-1 motion-reduce:hover:translate-y-0"
      >
        <span className="relative block aspect-square overflow-hidden rounded-md bg-surface-muted">
          <ProductImage
            image={card.image}
            sizes="(min-width: 1024px) 14vw, (min-width: 640px) 28vw, 44vw"
            className="size-full mix-blend-multiply transition-transform duration-500 group-hover:scale-105"
          />
          {card.discountPercent ? (
            <span className="absolute top-2 left-2 rounded-full bg-accent px-2 py-0.5 text-caption font-bold text-inverse">
              −{card.discountPercent}%
            </span>
          ) : null}
        </span>
        <span className="mt-2 line-clamp-1 px-1 text-meta font-bold text-ink">{card.title}</span>
        <Price
          amountMinor={card.priceMinor}
          compareAtMinor={card.compareAtMinor}
          size="sm"
          className="px-1 pb-1"
        />
      </Link>
    </li>
  );
}

/** Deals products out round-robin into columns so each column mixes categories. */
function splitIntoColumns(products: StoreProductCard[], count: number): StoreProductCard[][] {
  const columns: StoreProductCard[][] = Array.from({ length: count }, () => []);
  products.slice(0, count * 4).forEach((product, index) => columns[index % count]!.push(product));
  return columns;
}
