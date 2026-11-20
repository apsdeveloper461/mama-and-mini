import { cva, type VariantProps } from 'class-variance-authority';
import { ChevronDown } from 'lucide-react';
import type { ComponentProps } from 'react';
import { cn } from '../lib/cn';
import { useFieldControlProps } from './field';

export const controlVariants = cva(
  [
    'w-full rounded-md border border-line-input bg-surface text-ink placeholder:text-ink-subtle',
    'transition-[border-color,box-shadow] duration-150',
    'hover:border-ink focus:border-ink focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus',
    'aria-invalid:border-danger aria-invalid:hover:border-danger',
    'disabled:cursor-not-allowed disabled:border-line-strong disabled:bg-disabled-bg disabled:text-disabled-ink',
    'read-only:bg-surface-muted',
  ],
  {
    variants: {
      density: {
        /** 48px, 16px text — storefront and any touch-first form (prevents iOS zoom). */
        comfortable: 'h-12 px-4 text-body',
        /** 40px, admin desktop forms. */
        compact: 'h-10 px-3 text-small',
      },
    },
    defaultVariants: { density: 'comfortable' },
  },
);

export type InputProps = ComponentProps<'input'> & VariantProps<typeof controlVariants>;

export function Input({ className, density, ...props }: InputProps) {
  const controlProps = useFieldControlProps(props);
  return <input className={cn(controlVariants({ density }), className)} {...controlProps} />;
}

export type TextareaProps = ComponentProps<'textarea'> & VariantProps<typeof controlVariants>;

export function Textarea({ className, density, rows = 4, ...props }: TextareaProps) {
  const controlProps = useFieldControlProps(props);
  return (
    <textarea
      rows={rows}
      className={cn(
        controlVariants({ density }),
        'h-auto min-h-24 py-3 leading-relaxed',
        className,
      )}
      {...controlProps}
    />
  );
}

export type SelectProps = ComponentProps<'select'> & VariantProps<typeof controlVariants>;

/** Native select: best keyboard, screen-reader and mobile picker support for short lists. */
export function Select({ className, density, children, ...props }: SelectProps) {
  const controlProps = useFieldControlProps(props);
  return (
    <div className="relative">
      <select
        className={cn(controlVariants({ density }), 'appearance-none pr-11', className)}
        {...controlProps}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute top-1/2 right-4 size-5 -translate-y-1/2 text-ink-muted"
      />
    </div>
  );
}
