import { cn } from '@mm/ui/server';
import {
  ArrowUpRight,
  Baby,
  CookingPot,
  Flower2,
  Gift,
  Smartphone,
  Sofa,
  Tag,
  type LucideIcon,
} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { DEPARTMENT_PHOTOS } from '@/lib/department-photos';
import type { NavCategory } from '@/lib/site';
import { SectionHeading } from './section-heading';

const ICONS: Record<string, LucideIcon> = {
  'mini-world': Baby,
  'mama-care': Flower2,
  'home-and-living': Sofa,
  'kitchen-and-dining': CookingPot,
  'smart-gadgets': Smartphone,
  'gifts-and-occasions': Gift,
};

const TINT: Record<string, string> = {
  mini: 'bg-mini',
  mama: 'bg-mama',
  home: 'bg-sky',
};

/** Tile shapes in order: one big feature, one wide, then small tiles; the deals tile closes the grid. */
const SHAPES = [
  'col-span-2 row-span-2 min-h-[22rem] lg:min-h-0',
  'col-span-2 min-h-44',
  'min-h-44',
  'min-h-44',
  'min-h-44',
  'min-h-44',
];

/**
 * Departments as a bento grid: the first departments get their lifestyle photo, the rest a soft
 * tint and an icon. Every tile is one link to the department.
 */
export function DepartmentGrid({ categories }: { categories: NavCategory[] }) {
  if (categories.length === 0) return null;
  const tiles = categories.slice(0, SHAPES.length);

  return (
    <section aria-labelledby="departments-heading" className="container-wide py-14 lg:py-20">
      <SectionHeading
        id="departments-heading"
        kicker="Shop by department"
        title="Start with what you need."
        description="Hand-picked for mothers, little ones and the home you share."
        action={{ label: 'Browse all', href: '/search' }}
      />
      <ul className="mt-8 grid auto-rows-[minmax(11rem,auto)] grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {tiles.map((category, index) => {
          const photo = index < 4 ? DEPARTMENT_PHOTOS[category.slug] : undefined;
          const Icon = ICONS[category.slug] ?? Gift;
          return (
            <li key={category.slug} className={SHAPES[index]}>
              <Link
                href={category.href}
                className={cn(
                  'group relative flex h-full flex-col justify-between overflow-hidden rounded-lg p-5 lg:p-6',
                  photo ? 'bg-brand-deep text-inverse' : TINT[category.audience ?? 'home'],
                )}
              >
                {photo ? (
                  <>
                    <Image
                      src={photo.src}
                      alt=""
                      fill
                      sizes="(min-width: 1024px) 50vw, 100vw"
                      className="object-cover transition-transform duration-700 ease-enter group-hover:scale-105 motion-reduce:group-hover:scale-100"
                    />
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-brand-deep/90 via-brand-deep/35 to-transparent"
                    />
                  </>
                ) : (
                  <span className="grid size-12 place-items-center rounded-full bg-surface text-brand shadow-e1 transition-transform group-hover:-rotate-6">
                    <Icon aria-hidden className="size-6" />
                  </span>
                )}
                <span className="relative mt-auto flex items-end justify-between gap-3">
                  <span>
                    <span
                      className={cn(
                        'block font-display leading-tight font-extrabold',
                        index === 0 ? 'text-[clamp(1.75rem,3vw,2.5rem)]' : 'text-h3',
                        photo ? 'text-inverse' : 'text-ink',
                      )}
                    >
                      {category.name}
                    </span>
                    {category.children.length > 0 ? (
                      <span
                        className={cn(
                          'mt-1 block text-meta font-medium',
                          photo ? 'text-inverse/85' : 'text-ink-muted',
                        )}
                      >
                        {category.children
                          .slice(0, 3)
                          .map((child) => child.name)
                          .join(' · ')}
                      </span>
                    ) : null}
                  </span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      'grid size-10 shrink-0 place-items-center rounded-full transition-transform group-hover:rotate-45',
                      photo ? 'bg-brand-sun text-ink' : 'bg-ink text-inverse',
                    )}
                  >
                    <ArrowUpRight className="size-5" />
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
        <li className="col-span-2 min-h-44">
          <Link
            href="/collections/under-rs-999"
            className="group relative flex h-full items-center justify-between gap-4 overflow-hidden rounded-lg bg-brand-sun p-5 text-ink lg:p-6"
          >
            <span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3 py-1 text-caption font-bold tracking-wide text-inverse uppercase">
                <Tag aria-hidden className="size-3.5" />
                Deals
              </span>
              <span className="mt-3 block font-display text-[clamp(1.5rem,2.6vw,2.25rem)] leading-tight font-extrabold">
                Everything under Rs 999
              </span>
              <span className="mt-1 block text-small font-medium">
                Little prices, big smiles. New picks every week.
              </span>
            </span>
            <span
              aria-hidden="true"
              className="grid size-12 shrink-0 place-items-center rounded-full bg-ink text-inverse transition-transform group-hover:rotate-45"
            >
              <ArrowUpRight className="size-6" />
            </span>
          </Link>
        </li>
      </ul>
    </section>
  );
}
