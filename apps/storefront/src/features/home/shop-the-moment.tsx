'use client';

import { ArrowRight } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';

type Spot = {
  id: string;
  /** Position on the photo, in percent. */
  x: number;
  y: number;
  name: string;
  note: string;
  href: string;
};

/** Points on the Mini World photo, each leading to the department for what it shows. */
const SPOTS: Spot[] = [
  {
    id: 'blocks',
    x: 11,
    y: 78,
    name: 'Toys & Games',
    note: 'Building blocks and puzzles that keep little hands busy and curious.',
    href: '/c/mini-world/toys-and-games',
  },
  {
    id: 'top',
    x: 70,
    y: 50,
    name: 'Kids & Baby Wear',
    note: 'Soft cotton everyday wear, from newborn sizes up to big kids.',
    href: '/c/mini-world/kids-and-baby-wear',
  },
  {
    id: 'flower',
    x: 75,
    y: 6,
    name: 'Kids Accessories',
    note: 'Hair clips, bands and little extras for dressing up.',
    href: '/c/mini-world/kids-accessories',
  },
  {
    id: 'pencils',
    x: 88,
    y: 82,
    name: 'School & Creativity',
    note: 'Colours, markers and craft sets for rainy afternoons.',
    href: '/c/mini-world/school-and-creativity',
  },
  {
    id: 'cushion',
    x: 92,
    y: 38,
    name: 'Cushions',
    note: 'Soft touches for the corner where the family gathers.',
    href: '/c/home-and-living/home-decor/cushions',
  },
];

/**
 * "Shop the moment": a lifestyle photo with points on the things in it. Choosing a point (by
 * pointer, touch or keyboard) shows a small card with a link to that department; the numbered
 * list beside the photo does the same, so nothing depends on hitting a small target.
 */
export function ShopTheMoment() {
  const [active, setActive] = useState<string>(SPOTS[0]!.id);
  const spot = SPOTS.find((candidate) => candidate.id === active) ?? SPOTS[0]!;

  return (
    <section aria-labelledby="moment-heading" className="container-wide py-16 lg:py-24">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label-mono text-ink-muted">Shop the moment</p>
          <h2
            id="moment-heading"
            className="rise-in mt-3 max-w-xl font-display font-extrabold text-[clamp(2rem,4.5vw,3.5rem)] leading-[1.05] text-ink"
          >
            One afternoon, <span className="text-brand">everything</span> in it.
          </h2>
        </div>
        <div className="max-w-sm">
          <p className="text-small text-ink-muted">
            Tap a point on the photo to see where to find it.
          </p>
          <Link
            href="/c/mini-world"
            className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-small font-semibold text-link underline-offset-4 hover:underline"
          >
            Explore Mini World
            <ArrowRight aria-hidden className="size-4" />
          </Link>
        </div>
      </div>

      <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-12">
        <div>
          <div className="relative aspect-[16/9] overflow-hidden rounded-xl bg-mini shadow-e2">
            <Image
              src="/images/home/mini-world-play.webp"
              alt="A mother and daughter building with colourful blocks at home"
              fill
              sizes="(min-width: 1024px) 70vw, 100vw"
              className="object-cover"
            />
            {SPOTS.map((candidate, index) => (
              <button
                key={candidate.id}
                type="button"
                className="hotspot"
                style={
                  { '--x': `${candidate.x}%`, '--y': `${candidate.y}%` } as React.CSSProperties
                }
                aria-pressed={candidate.id === active}
                aria-label={`${index + 1}: ${candidate.name}`}
                onClick={() => setActive(candidate.id)}
              />
            ))}
          </div>
          <div
            key={spot.id}
            className="moment-card mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 rounded-lg border border-line bg-surface p-4 shadow-e1"
            aria-live="polite"
          >
            <div>
              <p className="font-display font-extrabold text-h3 text-ink">{spot.name}</p>
              <p className="mt-1 text-meta text-ink-muted">{spot.note}</p>
            </div>
            <Link
              href={spot.href}
              className="inline-flex min-h-11 items-center gap-1.5 text-small font-semibold text-link underline-offset-4 hover:underline"
            >
              Shop {spot.name}
              <ArrowRight aria-hidden className="size-4" />
            </Link>
          </div>
        </div>

        <ol className="flex flex-col divide-y divide-line border-y border-line">
          {SPOTS.map((candidate, index) => (
            <li key={candidate.id}>
              <button
                type="button"
                onClick={() => setActive(candidate.id)}
                aria-pressed={candidate.id === active}
                className="group flex w-full items-baseline gap-4 py-3 text-left"
              >
                <span className="label-mono text-ink-muted">0{index + 1}</span>
                <span
                  className={
                    candidate.id === active
                      ? 'font-display text-xl font-bold text-accent'
                      : 'font-display font-extrabold text-xl text-ink transition-colors group-hover:text-accent'
                  }
                >
                  {candidate.name}
                </span>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
