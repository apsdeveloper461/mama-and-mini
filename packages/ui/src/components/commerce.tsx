import { discountPercent, formatPKR } from '@mm/utils';
import { Star } from 'lucide-react';
import { cn } from '../lib/cn';

export type PriceProps = {
  /** Price the customer pays, in paisa. */
  amountMinor: number;
  /** Original ("actual") price in paisa when the item is on sale. */
  compareAtMinor?: number | null;
  size?: 'sm' | 'md' | 'lg';
  /** Show "Save Rs 300 (20%)". */
  showSaving?: boolean;
  className?: string;
};

const priceSize = {
  sm: 'text-small',
  md: 'text-price',
  lg: 'text-price-lg',
} as const;

export function Price({
  amountMinor,
  compareAtMinor,
  size = 'md',
  showSaving = false,
  className,
}: PriceProps) {
  const onSale = compareAtMinor != null && compareAtMinor > amountMinor;
  const saving = onSale ? compareAtMinor - amountMinor : 0;
  return (
    <div className={cn('flex flex-wrap items-baseline gap-x-2 gap-y-0.5', className)}>
      <span
        className={cn(
          'font-semibold tabular-nums',
          onSale ? 'text-accent' : 'text-ink',
          priceSize[size],
        )}
      >
        {onSale ? <span className="sr-only">Sale price </span> : null}
        {formatPKR(amountMinor)}
      </span>
      {onSale ? (
        <s className="text-small text-ink-muted tabular-nums">
          <span className="sr-only">Original price </span>
          {formatPKR(compareAtMinor)}
        </s>
      ) : null}
      {onSale && showSaving ? (
        <span className="w-full text-meta font-medium text-success">
          You save {formatPKR(saving)} ({discountPercent(compareAtMinor, amountMinor)}%)
        </span>
      ) : null}
    </div>
  );
}

export type RatingProps = {
  /** Average rating, 0–5. */
  value: number;
  count?: number;
  size?: 'sm' | 'md';
  className?: string;
};

/** Stars are decorative; the numeric value and count carry the meaning (WCAG 1.4.1). */
export function Rating({ value, count, size = 'sm', className }: RatingProps) {
  const rounded = Math.round(value * 2) / 2;
  const label = `Rated ${value.toFixed(1)} out of 5${count != null ? ` from ${count} review${count === 1 ? '' : 's'}` : ''}`;
  const starSize = size === 'sm' ? 'size-4' : 'size-5';
  return (
    <div className={cn('inline-flex items-center gap-1.5', className)}>
      <span className="sr-only">{label}</span>
      <span aria-hidden className="flex">
        {Array.from({ length: 5 }, (_, index) => {
          const fill = rounded - index >= 1 ? 'full' : rounded - index === 0.5 ? 'half' : 'empty';
          return (
            <span key={index} className={cn('relative', starSize)}>
              <Star className={cn('absolute inset-0 text-line-strong', starSize)} />
              {fill !== 'empty' ? (
                <span
                  className={cn('absolute inset-0 overflow-hidden', fill === 'half' && 'w-1/2')}
                >
                  <Star className={cn('fill-brand-sun text-brand-sun', starSize)} />
                </span>
              ) : null}
            </span>
          );
        })}
      </span>
      <span aria-hidden className="text-meta font-semibold text-ink tabular-nums">
        {value.toFixed(1)}
      </span>
      {count != null ? (
        <span aria-hidden className="text-meta text-ink-muted tabular-nums">
          ({count})
        </span>
      ) : null}
    </div>
  );
}
