import { cn } from '@mm/ui/server';
import {
  Baby,
  CookingPot,
  Flower2,
  Gift,
  Smartphone,
  Sofa,
  Tag,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { Reveal } from '@/components/reveal';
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

const RING: Record<string, string> = {
  mini: 'bg-mini ring-brand-mint',
  mama: 'bg-mama ring-rose-300',
  home: 'bg-surface ring-line-strong',
};

/**
 * Category circles (docs/PLAN.md §5.4 Home 3): a scroll-snap row on phones (3.5 visible so the peek
 * signals more), a single row of seven on desktop. Illustrated icons stand in for category photos.
 */
export function CategoryCircles({ categories }: { categories: NavCategory[] }) {
  const items = [
    ...categories.map((c) => ({
      key: c.slug,
      name: c.name,
      href: c.href,
      audience: c.audience ?? 'home',
      icon: ICONS[c.slug] ?? Gift,
    })),
    { key: 'deals', name: 'Deals', href: '/collections/under-rs-999', audience: 'deal', icon: Tag },
  ];

  return (
    <section aria-labelledby="categories-heading" className="container-wide py-14 lg:py-20">
      <SectionHeading id="categories-heading" title="What are you shopping for today?" />
      <Reveal replay>
        <ul className="no-scrollbar -mx-4 mt-6 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 py-3 sm:mx-0 sm:scroll-px-0 sm:px-0 lg:grid lg:grid-cols-7 lg:gap-6 lg:overflow-visible">
          {items.map(({ key, name, href, audience, icon: Icon }) => (
            <li
              key={key}
              className="w-[calc((100%-3rem)/3.5)] shrink-0 snap-start sm:w-28 lg:w-auto"
            >
              <Link href={href} className="group flex flex-col items-center gap-3 text-center">
                <span
                  className={cn(
                    'grid aspect-square w-full max-w-32 place-items-center rounded-full ring-2 ring-offset-4 ring-offset-canvas',
                    'transition-[transform,box-shadow] duration-200 group-hover:scale-[1.06] group-hover:shadow-e2 group-active:scale-95',
                    audience === 'deal' ? 'bg-deal ring-brand-sun' : RING[audience],
                  )}
                >
                  <Icon aria-hidden className="circle-icon size-1/3 text-ink" strokeWidth={1.5} />
                </span>
                <span className="text-small leading-snug font-medium text-ink group-hover:underline">
                  {name}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Reveal>
    </section>
  );
}
