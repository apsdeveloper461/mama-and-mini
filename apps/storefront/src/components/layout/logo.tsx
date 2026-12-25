import { cn } from '@mm/ui/server';
import Link from 'next/link';

/**
 * Wordmark: a raspberry badge with a sunny heart, then "Mama & Mini" in the bold display face.
 * Replaced by the final logo artwork once it is produced (docs/PLAN.md C1).
 * The visible words form the link's accessible name (WCAG 2.5.3 label in name).
 * Small phones get a compact version, and the narrowest only the words, so the header's search and
 * cart buttons stay on screen.
 */
export function Logo({ className, tagline = false }: { className?: string; tagline?: boolean }) {
  return (
    <Link
      href="/"
      className={cn(
        'group inline-flex min-h-11 items-center gap-2.5 max-[400px]:gap-1.5',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="grid size-10 shrink-0 place-items-center rounded-[0.85rem] bg-action shadow-e1 transition-transform duration-300 group-hover:-rotate-6 max-[400px]:size-8 max-[400px]:rounded-[0.7rem] max-[360px]:hidden"
      >
        <svg viewBox="0 0 24 24" className="size-6 max-[400px]:size-5">
          <path
            className="fill-brand-sun"
            d="M12 20.5s-7.5-4.4-7.5-10A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.9c0 5.6-7.5 10-7.5 10Z"
          />
          <circle className="fill-action" cx="9.6" cy="11" r="1" />
          <circle className="fill-action" cx="14.4" cy="11" r="1" />
        </svg>
      </span>
      <span className="flex flex-col leading-none">
        <span className="font-display text-[1.45rem] font-extrabold tracking-tight whitespace-nowrap text-ink max-[400px]:text-[1.25rem]">
          Mama <span className="text-brand">&amp;</span> Mini
        </span>
        {tagline ? (
          <span className="mt-1 text-[0.625rem] font-semibold tracking-[0.18em] text-ink-muted uppercase">
            Love · Care · Everyday Joys
          </span>
        ) : null}
      </span>
      <span className="sr-only"> — home</span>
    </Link>
  );
}
