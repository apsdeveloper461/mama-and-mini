import { CircleAlert, RotateCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../lib/cn';
import { Button } from './button';

export type ErrorStateProps = {
  title?: ReactNode;
  description?: ReactNode;
  onRetry?: () => void;
  /** Request ID or short code the customer can quote to support. */
  reference?: string;
  extraAction?: ReactNode;
  className?: string;
};

export function ErrorState({
  title = 'Something went wrong',
  description = "It's not you — please try again in a moment.",
  onRetry,
  reference,
  extraAction,
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        'mx-auto flex max-w-md flex-col items-center gap-3 px-4 py-12 text-center',
        className,
      )}
    >
      <CircleAlert aria-hidden className="size-10 text-danger" />
      <h2 className="font-display font-extrabold text-h2 text-ink">{title}</h2>
      <p className="text-body text-ink-muted">{description}</p>
      <div className="mt-2 flex flex-wrap justify-center gap-3">
        {onRetry ? (
          <Button onClick={onRetry} leadingIcon={<RotateCw />}>
            Try again
          </Button>
        ) : null}
        {extraAction}
      </div>
      {reference ? <p className="text-caption text-ink-muted">Reference: {reference}</p> : null}
    </div>
  );
}
