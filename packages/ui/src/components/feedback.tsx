import { cva, type VariantProps } from 'class-variance-authority';
import { CircleAlert, CircleCheck, Info } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '../lib/cn';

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

const alertTones = {
  error: { icon: CircleAlert, className: 'border border-danger bg-danger-bg text-danger' },
  success: { icon: CircleCheck, className: 'bg-success-bg text-success' },
  info: { icon: Info, className: 'bg-info-bg text-info' },
} as const;

export type AlertProps = Omit<ComponentProps<'div'>, 'role'> & {
  tone?: keyof typeof alertTones;
  title?: ReactNode;
};

/**
 * Inline message near the thing it's about (form result, page notice). Errors are announced
 * assertively (role="alert"); success and info politely (role="status"). Never colour alone: every
 * tone has an icon and text.
 */
export function Alert({ tone = 'info', title, className, children, ...props }: AlertProps) {
  const { icon: Icon, className: toneClass } = alertTones[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn('flex gap-2 rounded-md p-3 text-small', toneClass, className)}
      {...props}
    >
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div>{children}</div> : null}
      </div>
    </div>
  );
}
