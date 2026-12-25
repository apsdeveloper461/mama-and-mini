import { cn } from '@mm/ui/server';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

const kickerTone = {
  brand: 'bg-mama text-accent',
  mint: 'bg-mini text-success',
  sun: 'bg-brand-sun text-ink',
} as const;

/**
 * Section heading: a small pill label, a big bold title, an optional line of detail and a
 * "View all" pill on the right (it drops under the title on phones).
 */
export function SectionHeading({
  id,
  title,
  kicker,
  description,
  action,
  tone = 'brand',
  className,
}: {
  id: string;
  title: ReactNode;
  kicker?: string;
  description?: ReactNode;
  action?: { label: string; href: string };
  tone?: keyof typeof kickerTone;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between sm:gap-8',
        className,
      )}
    >
      <div className="max-w-2xl">
        {kicker ? (
          <p
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-caption font-bold tracking-wide uppercase',
              kickerTone[tone],
            )}
          >
            <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
            {kicker}
          </p>
        ) : null}
        <h2
          id={id}
          className="mt-3 font-display text-h2 font-extrabold tracking-tight text-balance text-ink"
        >
          {title}
        </h2>
        {description ? <p className="mt-2 text-small text-ink-muted">{description}</p> : null}
      </div>
      {action ? (
        <Link
          href={action.href}
          className="group inline-flex min-h-11 shrink-0 items-center gap-2 self-start rounded-full border-[1.5px] border-line-strong bg-surface px-5 text-small font-bold text-ink transition-colors hover:border-ink hover:bg-ink hover:text-inverse sm:self-auto"
        >
          {action.label}
          <ArrowRight
            aria-hidden
            className="size-4 transition-transform group-hover:translate-x-0.5"
          />
        </Link>
      ) : null}
    </div>
  );
}
