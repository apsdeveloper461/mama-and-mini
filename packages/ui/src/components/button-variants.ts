import { cva } from 'class-variance-authority';

export const buttonVariants = cva(
  [
    'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full font-sans font-semibold select-none',
    'transition-[background-color,color,border-color,box-shadow,transform] duration-150 ease-enter',
    'active:scale-[0.98] [&_svg]:size-5 [&_svg]:shrink-0',
    'disabled:pointer-events-none disabled:border-transparent disabled:bg-disabled-bg disabled:text-disabled-ink',
    'aria-disabled:pointer-events-none aria-disabled:border-transparent aria-disabled:bg-disabled-bg aria-disabled:text-disabled-ink',
  ],
  {
    variants: {
      variant: {
        primary: 'bg-action text-action-ink hover:bg-action-hover active:bg-action-pressed',
        secondary: 'border-[1.5px] border-ink bg-surface text-ink hover:bg-surface-muted',
        ghost: 'bg-transparent text-ink hover:bg-surface-muted',
        danger: 'bg-danger text-action-ink hover:bg-action-pressed',
        whatsapp: 'border border-line-strong bg-surface text-ink hover:bg-surface-muted',
        link: 'h-auto rounded-none px-0 text-link underline underline-offset-4 hover:text-link-hover active:scale-100',
      },
      size: {
        sm: 'h-9 px-4 text-small',
        md: 'h-11 px-5 text-body',
        lg: 'h-13 px-7 text-body',
        icon: 'size-11 p-0',
        'icon-sm': 'size-9 p-0 [&_svg]:size-4',
      },
      fullWidth: {
        true: 'w-full',
      },
      /** Busy, not unavailable: keeps the variant's colours so "Place order" doesn't flash grey. */
      loading: {
        true: 'cursor-wait',
      },
    },
    compoundVariants: [
      {
        variant: 'link',
        className:
          'h-auto px-0 disabled:bg-transparent disabled:no-underline aria-disabled:bg-transparent',
      },
      {
        // A quiet button stays quiet when unavailable: no grey disc, just a dimmed label/icon.
        variant: 'ghost',
        className: 'disabled:bg-transparent aria-disabled:bg-transparent',
      },
      {
        variant: 'primary',
        loading: true,
        className: 'disabled:bg-action disabled:text-action-ink',
      },
      {
        variant: 'secondary',
        loading: true,
        className: 'disabled:border-ink disabled:bg-surface disabled:text-ink',
      },
      { variant: 'ghost', loading: true, className: 'disabled:bg-transparent disabled:text-ink' },
      {
        variant: 'danger',
        loading: true,
        className: 'disabled:bg-danger disabled:text-action-ink',
      },
      {
        variant: 'whatsapp',
        loading: true,
        className: 'disabled:border-line-strong disabled:bg-surface disabled:text-ink',
      },
    ],
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);
