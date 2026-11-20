import { cva, type VariantProps } from 'class-variance-authority';
import { CircleAlert, RotateCw } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { Toaster as SonnerToaster, toast } from 'sonner';
import { cn } from '../lib/cn';
import { Button } from './button';

export const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-caption font-semibold uppercase tracking-wide',
  {
    variants: {
      tone: {
        sale: 'bg-brand-sun text-ink',
        bestseller: 'bg-brand-sun text-ink',
        new: 'bg-mini text-success',
        mama: 'bg-mama text-accent',
        mini: 'bg-mini text-success font-kids normal-case tracking-normal',
        neutral: 'bg-surface-muted text-ink',
        muted: 'bg-disabled-bg text-ink',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
);

export type BadgeProps = ComponentProps<'span'> & VariantProps<typeof badgeVariants>;

export function Badge({ className, tone, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}

const pillTones = {
  neutral: 'bg-surface-muted text-ink before:bg-ink-subtle',
  info: 'bg-info-bg text-info before:bg-info',
  success: 'bg-success-bg text-success before:bg-success',
  warning: 'bg-warning-bg text-warning before:bg-warning',
  danger: 'bg-danger-bg text-danger before:bg-danger',
  mama: 'bg-mama text-accent before:bg-accent',
} as const;

export type StatusTone = keyof typeof pillTones;

export type StatusPillProps = ComponentProps<'span'> & { tone?: StatusTone };

/** Status label with a dot; tone is a secondary cue — the text always carries the meaning. */
export function StatusPill({ tone = 'neutral', className, ...props }: StatusPillProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-meta font-semibold whitespace-nowrap',
        'before:size-1.5 before:rounded-full before:content-[""]',
        pillTones[tone],
        className,
      )}
      {...props}
    />
  );
}

export function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div aria-hidden className={cn('animate-pulse rounded-md bg-plum-100', className)} {...props} />
  );
}

export type EmptyStateProps = {
  title: ReactNode;
  description?: ReactNode;
  illustration?: ReactNode;
  action?: ReactNode;
  className?: string;
};

export function EmptyState({
  title,
  description,
  illustration,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'mx-auto flex max-w-md flex-col items-center gap-3 px-4 py-12 text-center',
        className,
      )}
    >
      {illustration ? (
        <div aria-hidden className="mb-2 text-brand">
          {illustration}
        </div>
      ) : null}
      <h2 className="font-display text-h2 text-ink">{title}</h2>
      {description ? <p className="text-body text-ink-muted">{description}</p> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}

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
      <h2 className="font-display text-h2 text-ink">{title}</h2>
      <p className="text-body text-ink-muted">{description}</p>
      <div className="mt-2 flex flex-wrap justify-center gap-3">
        {onRetry ? (
          <Button onClick={onRetry} leadingIcon={<RotateCw />}>
            Try again
          </Button>
        ) : null}
        {extraAction}
      </div>
      {reference ? <p className="text-caption text-ink-subtle">Reference: {reference}</p> : null}
    </div>
  );
}

export type ToasterProps = ComponentProps<typeof SonnerToaster>;

/** Mount once per app. Success/info toasts auto-dismiss after 5s; errors stay until dismissed. */
export function Toaster(props: ToasterProps) {
  return (
    <SonnerToaster
      position="bottom-center"
      duration={5000}
      closeButton
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            'flex w-full items-start gap-3 rounded-lg border border-line bg-surface p-4 text-small text-ink shadow-e3 sm:w-96',
          title: 'font-semibold',
          description: 'text-ink-muted',
          actionButton:
            'ml-auto rounded-full bg-ink px-3 py-1 text-meta font-semibold text-inverse',
          closeButton: 'text-ink-muted',
          error: 'border-danger',
          success: 'border-success',
        },
      }}
      {...props}
    />
  );
}

/** Thin wrapper so apps import toast from one place; errors persist until dismissed. */
export const notify = {
  success: (message: ReactNode, options?: Parameters<typeof toast.success>[1]) =>
    toast.success(message, options),
  info: (message: ReactNode, options?: Parameters<typeof toast.info>[1]) =>
    toast.info(message, options),
  error: (message: ReactNode, options?: Parameters<typeof toast.error>[1]) =>
    toast.error(message, { duration: Number.POSITIVE_INFINITY, ...options }),
  dismiss: toast.dismiss,
};
