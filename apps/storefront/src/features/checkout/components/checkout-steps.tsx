'use client';

import { cn } from '@mm/ui';
import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';

const STEPS = ['Your details', 'Delivery address', 'Delivery and payment'] as const;

/**
 * A slim progress bar for checkout, pinned under the header: which step you're looking at, and a
 * tick on each step that's filled in correctly. Each step jumps to its section.
 */
export function CheckoutSteps({ done }: { done: boolean[] }) {
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    if (!('IntersectionObserver' in window)) return;
    const sections = STEPS.map((_, index) =>
      document.getElementById(`checkout-step-${index + 1}`)?.closest('section'),
    );
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setCurrent(sections.indexOf(entry.target as HTMLElement));
        }
      },
      // A section is current while it crosses the upper middle of the screen.
      { rootMargin: '-30% 0px -60% 0px' },
    );
    sections.forEach((section) => section && observer.observe(section));
    return () => observer.disconnect();
  }, []);

  const completed = done.filter(Boolean).length;

  return (
    <nav
      aria-label="Checkout steps"
      className="sticky top-16 z-20 -mx-4 border-b border-line bg-canvas/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border sm:px-4"
    >
      <ol className="flex items-center gap-2 sm:gap-4">
        {STEPS.map((label, index) => (
          <li
            key={label}
            className={cn(
              'flex items-center gap-2',
              index === current ? 'shrink-0 sm:flex-1' : 'min-w-0 flex-1',
            )}
          >
            <button
              type="button"
              onClick={() =>
                document
                  .getElementById(`checkout-step-${index + 1}`)
                  ?.closest('section')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
              aria-current={index === current ? 'step' : undefined}
              className="group flex min-h-11 min-w-0 items-center gap-2 text-left"
            >
              <span
                aria-hidden
                className={cn(
                  'grid size-7 shrink-0 place-items-center rounded-full text-meta font-semibold transition-colors duration-300',
                  done[index]
                    ? 'bg-success text-inverse'
                    : index === current
                      ? 'bg-ink text-inverse'
                      : 'bg-surface-muted text-ink-muted group-hover:bg-line',
                )}
              >
                {done[index] ? <Check className="size-4 animate-pop" strokeWidth={3} /> : index + 1}
              </span>
              <span
                className={cn(
                  'text-small',
                  index === current ? 'whitespace-nowrap' : 'truncate',
                  index === current ? 'font-semibold text-ink' : 'text-ink-muted',
                  // Phones show only the current step's name.
                  index === current ? 'inline' : 'sr-only sm:not-sr-only sm:inline',
                )}
              >
                {label}
                {done[index] ? <span className="sr-only"> (done)</span> : null}
              </span>
            </button>
            {index < STEPS.length - 1 ? (
              <span
                aria-hidden
                className="h-0.5 min-w-4 flex-1 overflow-hidden rounded-full bg-line"
              >
                <span
                  className="block h-full origin-left bg-success transition-transform duration-500 ease-enter"
                  style={{ transform: `scaleX(${done[index] ? 1 : 0})` }}
                />
              </span>
            ) : null}
          </li>
        ))}
      </ol>
      <p className="sr-only" aria-live="polite">
        {completed} of {STEPS.length} steps done
      </p>
    </nav>
  );
}
