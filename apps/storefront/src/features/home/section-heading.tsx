import { cn } from '@mm/ui/server';
import Link from 'next/link';
import type { ReactNode } from 'react';

/** Question-led, warm section headings with an optional "View all" link. */
export function SectionHeading({
  id,
  title,
  kicker,
  action,
  className,
  kids = false,
}: {
  id: string;
  title: ReactNode;
  kicker?: string;
  action?: { label: string; href: string };
  className?: string;
  kids?: boolean;
}) {
  return (
    <div className={cn('flex items-end justify-between gap-4', className)}>
      <div>
        {kicker ? (
          <p className="text-small font-semibold tracking-wide text-link uppercase">{kicker}</p>
        ) : null}
        <h2
          id={id}
          className={cn('mt-1 text-h2 font-semibold text-ink', kids ? 'font-kids' : 'font-display')}
        >
          {title}
        </h2>
      </div>
      {action ? (
        <Link
          href={action.href}
          className="shrink-0 text-small font-semibold text-link underline underline-offset-4 hover:text-link-hover"
        >
          {action.label}
        </Link>
      ) : null}
    </div>
  );
}
