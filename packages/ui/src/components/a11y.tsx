import type { ComponentProps } from 'react';
import { cn } from '../lib/cn';

export function VisuallyHidden({ className, ...props }: ComponentProps<'span'>) {
  return <span className={cn('sr-only', className)} {...props} />;
}

export type SkipLinkProps = ComponentProps<'a'> & { targetId?: string };

/** First focusable element on every page; jumps keyboard users past the header. */
export function SkipLink({ targetId = 'main', className, children, ...props }: SkipLinkProps) {
  return (
    <a
      href={`#${targetId}`}
      className={cn(
        'sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[90]',
        'focus:rounded-full focus:bg-ink focus:px-5 focus:py-3 focus:text-small focus:font-semibold focus:text-inverse',
        className,
      )}
      {...props}
    >
      {children ?? 'Skip to main content'}
    </a>
  );
}
