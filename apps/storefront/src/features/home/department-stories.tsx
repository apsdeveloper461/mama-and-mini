'use client';

import { cn } from '@mm/ui';
import { ArrowRight } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { NavCategory } from '@/lib/site';

type Story = { slug: string; image: string; alt: string; line: string };

/** The four big departments, each with a photo and one line in the brand's voice. */
const STORIES: Story[] = [
  {
    slug: 'mini-world',
    image: '/images/home/toys-play.webp',
    alt: 'A little girl in a red dress playing with soft toys and blocks',
    line: 'Toys that make little ones giggle, and everyday care that keeps them comfy.',
  },
  {
    slug: 'mama-care',
    image: '/images/home/self-care-cream.webp',
    alt: 'A woman smoothing cream onto her cheek',
    line: 'Skincare, hair care and small comforts, so you get a moment for yourself too.',
  },
  {
    slug: 'kitchen-and-dining',
    image: '/images/home/kitchen-cooking.webp',
    alt: 'A woman cooking colourful vegetables in a pan',
    line: 'Choppers, storage and serveware that make the daily cooking quicker.',
  },
  {
    slug: 'home-and-living',
    image: '/images/home/home-living-room.webp',
    alt: 'A warm living room with beige sofas, cushions and plants',
    line: 'Cushions, lighting and clever storage for a home that feels like yours.',
  },
];

/**
 * Departments as a pinned photo beside a numbered list: on wide screens the photo stays in place
 * and crossfades to each department as its row scrolls past. On phones each row shows its own
 * photo. Sub-department links come from the live category tree.
 */
export function DepartmentStories({ categories }: { categories: NavCategory[] }) {
  const stories = STORIES.flatMap((story) => {
    const category = categories.find((candidate) => candidate.slug === story.slug);
    return category ? [{ ...story, category }] : [];
  });
  const [active, setActive] = useState(0);
  const rows = useRef<Array<HTMLLIElement | null>>([]);

  useEffect(() => {
    if (!('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(Number((entry.target as HTMLElement).dataset.index));
        }
      },
      // A row counts as current while it crosses the middle of the screen.
      { rootMargin: '-45% 0px -45% 0px' },
    );
    rows.current.forEach((row) => row && observer.observe(row));
    return () => observer.disconnect();
  }, [stories.length]);

  if (stories.length === 0) return null;

  return (
    <section aria-labelledby="departments-heading" className="bg-canvas py-16 lg:py-24">
      <div className="container-wide">
        <p className="label-mono text-ink-muted">Departments</p>
        <h2
          id="departments-heading"
          className="rise-in mt-3 max-w-2xl font-display text-[clamp(2rem,4.5vw,3.5rem)] leading-[1.05] text-ink"
        >
          For Mama, for Mini, <span className="text-accent italic">and for home.</span>
        </h2>

        <div className="mt-12 grid gap-10 lg:grid-cols-2 lg:gap-16">
          {/* Wide screens: one photo, pinned, crossfading as the list scrolls. */}
          <div className="hidden lg:block">
            <div className="sticky top-28 aspect-[4/5] overflow-hidden rounded-xl bg-surface-muted shadow-e2">
              {stories.map((story, index) => (
                <Image
                  key={story.slug}
                  src={story.image}
                  alt={index === active ? story.alt : ''}
                  aria-hidden={index === active ? undefined : true}
                  fill
                  sizes="45vw"
                  className={cn(
                    'object-cover transition-[opacity,transform] duration-700 ease-enter motion-reduce:transition-none',
                    index === active ? 'scale-100 opacity-100' : 'scale-105 opacity-0',
                  )}
                />
              ))}
              <span className="label-mono absolute bottom-4 left-4 rounded-full bg-surface/90 px-3 py-1.5 text-ink">
                0{active + 1} / 0{stories.length}
              </span>
            </div>
          </div>

          <ol className="flex flex-col">
            {stories.map((story, index) => (
              <li
                key={story.slug}
                ref={(element) => {
                  rows.current[index] = element;
                }}
                data-index={index}
                className={cn(
                  'flex flex-col justify-center border-t-2 py-8 transition-colors duration-500 lg:min-h-[70svh]',
                  // The current row is marked by a dark rule and a rose number (text keeps full contrast).
                  index === active ? 'border-ink' : 'border-line',
                )}
              >
                <div className="relative mb-6 aspect-[4/3] overflow-hidden rounded-xl lg:hidden">
                  <Image
                    src={story.image}
                    alt={story.alt}
                    fill
                    sizes="100vw"
                    className="object-cover"
                  />
                </div>
                <p
                  className={cn(
                    'label-mono transition-colors',
                    index === active ? 'text-accent' : 'text-ink-muted',
                  )}
                >
                  0{index + 1}
                </p>
                <h3 className="mt-2 font-display text-[clamp(2rem,4vw,3.25rem)] leading-none text-ink">
                  {story.category.name}
                </h3>
                <p className="mt-4 max-w-md text-body text-ink-muted">{story.line}</p>
                {story.category.children.length > 0 ? (
                  <ul className="mt-5 flex flex-wrap gap-2">
                    {story.category.children.slice(0, 4).map((child) => (
                      <li key={child.slug}>
                        <Link
                          href={child.href}
                          className="inline-flex min-h-10 items-center rounded-full border border-line-strong bg-surface px-4 text-small text-ink transition-colors hover:border-ink hover:bg-ink hover:text-inverse"
                        >
                          {child.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <Link
                  href={story.category.href}
                  className="mt-6 inline-flex min-h-11 items-center gap-2 self-start text-small font-semibold text-link underline-offset-4 hover:underline"
                >
                  Shop {story.category.name}
                  <ArrowRight aria-hidden className="size-4" />
                </Link>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
