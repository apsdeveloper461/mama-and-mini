import { ArrowUpRight } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { AGE_LINKS } from '@/lib/site';
import { SectionHeading } from './section-heading';

/** One photo per age group, in AGE_LINKS order (credits: features/home/ASSET-CREDITS.md). */
const AGE_PHOTOS = [
  { src: '/images/home/age-newborn.webp', alt: 'A baby laughing in a red cloth hammock' },
  { src: '/images/home/age-toddler.webp', alt: 'A smiling toddler sitting on the grass' },
  {
    src: '/images/home/age-little-kids.webp',
    alt: 'A child scribbling with bright felt-tip pens',
  },
  {
    src: '/images/home/age-big-kids.webp',
    alt: 'Two schoolboys reading at a desk with their school bags',
  },
] as const;

/** Tints that cycle under the cards, so the row feels playful without competing with the photos. */
const TINTS = ['bg-mama', 'bg-mini', 'bg-deal', 'bg-sky'] as const;

/** Shop by age (docs/PLAN.md §5.4): the four age groups as large photo cards. */
export function ShopByAge() {
  return (
    <section id="shop-by-age" aria-labelledby="shop-by-age-heading" className="py-14 lg:py-20">
      <div className="container-wide">
        <SectionHeading
          id="shop-by-age-heading"
          kicker="Shop by age"
          title={
            <>
              Who are you <span className="marker">shopping for?</span>
            </>
          }
          description="Toys, clothes and care picked for each stage, from the first cuddle to the first school bag."
        />
        <ul className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {AGE_LINKS.map((age, index) => {
            const photo = AGE_PHOTOS[index];
            return (
              <li key={age.group}>
                <Link
                  href={age.href}
                  className={`group flex h-full flex-col overflow-hidden rounded-xl p-2 transition-transform duration-300 hover:-translate-y-1 motion-reduce:hover:translate-y-0 ${TINTS[index % TINTS.length]}`}
                >
                  {photo ? (
                    <span className="relative block aspect-[4/3] overflow-hidden rounded-lg">
                      <Image
                        src={photo.src}
                        alt={photo.alt}
                        fill
                        sizes="(min-width: 1024px) 24vw, 46vw"
                        className="object-cover transition-transform duration-700 ease-enter group-hover:scale-105 motion-reduce:group-hover:scale-100"
                      />
                    </span>
                  ) : null}
                  <span className="flex items-end justify-between gap-3 px-2 pt-3 pb-2 sm:px-3">
                    <span>
                      <span className="block font-display text-xl font-extrabold text-ink sm:text-2xl">
                        {age.label}
                      </span>
                      <span className="text-meta font-medium text-ink-muted">{age.range}</span>
                    </span>
                    <span
                      aria-hidden="true"
                      className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-inverse transition-[transform,background-color] duration-300 group-hover:rotate-45 group-hover:bg-action"
                    >
                      <ArrowUpRight className="size-5" />
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
