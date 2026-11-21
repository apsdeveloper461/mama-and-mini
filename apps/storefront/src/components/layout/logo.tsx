import { cn } from '@mm/ui/server';
import Link from 'next/link';

/**
 * Interim wordmark from the brand spec: "Mama" in rose serif, "&" in sunny yellow, "Mini" in rounded
 * mint. Replaced by the mother-and-baby heart logo once it is produced (docs/PLAN.md C1).
 * The visible words form the link's accessible name (WCAG 2.5.3 label in name).
 */
export function Logo({ className, tagline = false }: { className?: string; tagline?: boolean }) {
  return (
    <Link
      href="/"
      className={cn('inline-flex min-h-11 flex-col justify-center leading-none', className)}
    >
      <span className="flex items-baseline gap-1 whitespace-nowrap">
        <span className="font-display text-[1.6rem] font-semibold tracking-tight text-brand">
          Mama
        </span>{' '}
        <span className="font-display text-[1.4rem] italic text-brand-sun">&amp;</span>{' '}
        <span className="font-kids text-[1.6rem] font-semibold text-link">Mini</span>
      </span>
      {tagline ? (
        <span className="mt-1 text-[0.625rem] font-medium uppercase tracking-[0.2em] text-ink-muted">
          Love · Care · Everyday Joys
        </span>
      ) : null}
      <span className="sr-only"> — home</span>
    </Link>
  );
}
