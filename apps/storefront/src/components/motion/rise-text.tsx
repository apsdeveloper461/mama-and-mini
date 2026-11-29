import { cn } from '@mm/ui/server';

/** A heading that settles into place as a single, short fade and rise. */
export function RiseText({
  text,
  className,
  delayMs = 0,
}: {
  text: string;
  className?: string;
  delayMs?: number;
}) {
  return (
    <span
      className={cn('rise-line', className)}
      style={{ '--d': `${delayMs}ms` } as React.CSSProperties}
    >
      {text}
    </span>
  );
}
