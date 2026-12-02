'use client';

import { formatPKR } from '@mm/utils';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { useId, useState } from 'react';
import type { NavCategory } from '@/lib/site';

const MIN = 500;
const MAX = 5_000;
const STEP = 250;

/**
 * Shop by budget: a ruler-style slider (a real range input, so keyboard and screen readers work)
 * with the amount in large type, then links into each department filtered to that price.
 */
export function ShopByBudget({ categories }: { categories: NavCategory[] }) {
  const [budget, setBudget] = useState(1_500);
  const inputId = useId();
  if (categories.length === 0) return null;
  const share = ((budget - MIN) / (MAX - MIN)) * 100;

  return (
    <section aria-labelledby="budget-heading" className="container-wide py-16 lg:py-24">
      <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
        <div>
          <p className="label-mono text-ink-muted">Shop by budget</p>
          <h2
            id="budget-heading"
            className="rise-in mt-3 font-display font-extrabold text-[clamp(2rem,4.5vw,3.5rem)] leading-[1.05] text-ink"
          >
            Set a budget, <span className="marker">we’ll find the rest.</span>
          </h2>
          <p className="mt-4 max-w-sm text-small text-ink-muted">
            Slide to what you’d like to spend, then pick where to look. Delivery is added at
            checkout.
          </p>
        </div>

        <div>
          <label htmlFor={inputId} className="flex items-baseline gap-3 text-ink">
            <span className="label-mono text-ink-muted">Up to</span>
            <output
              htmlFor={inputId}
              className="font-display font-extrabold text-[clamp(3.5rem,9vw,7rem)] leading-none tabular-nums"
            >
              {formatPKR(budget * 100)}
            </output>
          </label>

          <div
            className="budget-ruler mt-6"
            style={{ '--share': `${share}%` } as React.CSSProperties}
          >
            <input
              id={inputId}
              type="range"
              min={MIN}
              max={MAX}
              step={STEP}
              value={budget}
              onChange={(event) => setBudget(Number(event.target.value))}
              aria-valuetext={`Up to ${formatPKR(budget * 100)}`}
              className="budget-range"
            />
          </div>
          <div className="mt-2 flex justify-between label-mono text-ink-muted" aria-hidden="true">
            <span>{formatPKR(MIN * 100)}</span>
            <span>{formatPKR(MAX * 100)}</span>
          </div>

          <ul className="mt-8 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {categories.map((category) => (
              <li key={category.slug}>
                <Link
                  href={`${category.href}?price=0-${budget}`}
                  className="group flex min-h-12 items-center justify-between gap-3 rounded-lg border border-line bg-surface px-4 py-3 transition-colors hover:border-ink"
                >
                  <span className="font-display font-extrabold text-lg text-ink">
                    {category.name}
                    <span className="sr-only"> under {formatPKR(budget * 100)}</span>
                  </span>
                  <ArrowRight
                    aria-hidden
                    className="size-5 shrink-0 text-ink-muted transition-transform group-hover:translate-x-1 group-hover:text-ink"
                  />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
