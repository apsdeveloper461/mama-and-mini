import { cva } from 'class-variance-authority';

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
