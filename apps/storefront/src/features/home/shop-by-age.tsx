import { Baby, BookOpen, Palette, Puzzle } from 'lucide-react';
import Link from 'next/link';
import { AGE_LINKS } from '@/lib/site';

const AGE_ICONS = [Baby, Puzzle, Palette, BookOpen] as const;

/** Shop by age (docs/PLAN.md §5.4): the four age groups as large, easy-to-tap cards. */
export function ShopByAge() {
  return (
    <section
      id="shop-by-age"
      aria-labelledby="shop-by-age-heading"
      className="bg-mini py-14 lg:py-20"
    >
      <div className="container-wide">
        <h2
          id="shop-by-age-heading"
          className="rise-in font-display font-extrabold text-[clamp(1.75rem,3.5vw,2.75rem)] leading-tight text-ink"
        >
          Who are you <span className="marker">shopping for?</span>
        </h2>
        <ul className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
          {AGE_LINKS.map((age, index) => {
            const Icon = AGE_ICONS[index] ?? Baby;
            return (
              <li key={age.group}>
                <Link
                  href={age.href}
                  className="group flex h-full flex-col items-start gap-1 rounded-xl border border-transparent bg-surface p-5 shadow-e1 transition-[border-color,transform] duration-200 hover:-translate-y-1 hover:border-brand-mint lg:p-6"
                >
                  <Icon aria-hidden className="size-8 text-success" strokeWidth={1.5} />
                  <span className="mt-3 font-display font-extrabold text-xl text-ink">
                    {age.label}
                  </span>
                  <span className="text-meta text-ink-muted">{age.range}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
