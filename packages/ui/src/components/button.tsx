import type { VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '../lib/cn';
export { buttonVariants } from './button-variants';
import { buttonVariants } from './button-variants';
import { Spinner } from './spinner';

export type ButtonProps = ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    /** Render the styles on a child element, e.g. a Next.js `<Link>`. */
    asChild?: boolean;
    /** Shows a spinner, keeps the label and blocks repeat clicks. */
    loading?: boolean;
    /** Text announced to screen readers while loading, e.g. "Placing your order…". */
    loadingLabel?: string;
    leadingIcon?: ReactNode;
    trailingIcon?: ReactNode;
  };

export function Button({
  className,
  variant,
  size,
  fullWidth,
  asChild = false,
  loading = false,
  loadingLabel,
  leadingIcon,
  trailingIcon,
  disabled,
  children,
  type,
  ...props
}: ButtonProps) {
  const classes = cn(buttonVariants({ variant, size, fullWidth, loading }), className);

  if (asChild) {
    return (
      <Slot.Root className={classes} {...props}>
        {children}
      </Slot.Root>
    );
  }

  return (
    <button
      type={type ?? 'button'}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? <Spinner /> : leadingIcon}
      {children}
      {loading && loadingLabel ? <span className="sr-only">{loadingLabel}</span> : null}
      {!loading && trailingIcon}
    </button>
  );
}

export type IconButtonProps = Omit<ButtonProps, 'size' | 'leadingIcon' | 'trailingIcon'> & {
  /** Required accessible name — icon-only buttons have no visible text. */
  label: string;
  size?: 'icon' | 'icon-sm';
};

export function IconButton({
  label,
  size = 'icon',
  variant = 'ghost',
  children,
  ...props
}: IconButtonProps) {
  return (
    <Button aria-label={label} title={label} size={size} variant={variant} {...props}>
      {children}
    </Button>
  );
}
