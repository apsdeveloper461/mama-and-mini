'use client';

import { AGE_GROUPS, AGE_GROUP_LABELS, PRICE_RANGES, type StoreProductList } from '@mm/contracts';
import { Button, Checkbox, RadioGroup, cn } from '@mm/ui';
import Link from 'next/link';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { listingHref, type ListingScope, type ListingState } from '../listing-params';

type Facets = StoreProductList['facets'];

export type FilterPanelProps = {
  facets: Facets;
  state: ListingState;
  onChange: (next: ListingState) => void;
  scope: ListingScope;
  /** On category pages subcategories are separate pages; elsewhere they narrow the results. */
  categoryMode: 'links' | 'filter';
  disabled?: boolean;
  /** Called when a subcategory link is followed (closes the mobile sheet). */
  onNavigate?: () => void;
};

const Count = ({ value }: { value: number }) => (
  <span className="text-ink-muted tabular-nums"> ({value})</span>
);

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="border-b border-line py-5 first:pt-0 last:border-b-0">
      <legend className="mb-3 text-small font-semibold text-ink">{title}</legend>
      {children}
    </fieldset>
  );
}

const ANY = 'any';
const CUSTOM = 'custom';

/**
 * The listing filters (docs/PLAN.md §5.4): category, age, price and availability, each option with
 * the number of products it would show. Options that would show nothing are disabled unless chosen.
 */
export function FilterPanel({
  facets,
  state,
  onChange,
  scope,
  categoryMode,
  disabled = false,
  onNavigate,
}: FilterPanelProps) {
  const id = useId().replace(/:/g, '');
  const presetId = state.price
    ? (PRICE_RANGES.find((r) => r.min === (state.price?.min ?? 0) && r.max === state.price?.max)
        ?.id ?? CUSTOM)
    : ANY;
  const [minDraft, setMinDraft] = useState(state.price?.min?.toString() ?? '');
  const [maxDraft, setMaxDraft] = useState(state.price?.max?.toString() ?? '');
  const [priceError, setPriceError] = useState<string | null>(null);

  const applyCustomPrice = (event: FormEvent) => {
    event.preventDefault();
    const min = minDraft.trim() ? Number(minDraft) : null;
    const max = maxDraft.trim() ? Number(maxDraft) : null;
    const valid = (value: number | null) =>
      value === null || (Number.isInteger(value) && value >= 0 && value <= 9_999_999);
    if (!valid(min) || !valid(max)) return setPriceError('Use whole rupees, like 1500.');
    if (min !== null && max !== null && min > max) {
      return setPriceError('The lowest price must be below the highest.');
    }
    setPriceError(null);
    onChange({ ...state, price: min === null && max === null ? null : { min, max } });
  };

  const categoryTitle =
    categoryMode === 'links' ? 'Shop by type' : state.category ? 'Narrow it down' : 'Category';

  return (
    <div className="flex flex-col">
      {facets.categories.length > 0 ? (
        <Group title={categoryTitle}>
          {categoryMode === 'links' ? (
            <ul className="flex flex-col gap-1">
              {facets.categories.map((category) => (
                <li key={category.path}>
                  <Link
                    href={listingHref(`/c/${category.path}`, state, { category: null })}
                    onClick={onNavigate}
                    className="flex min-h-11 items-center justify-between gap-3 rounded-md px-2 text-body text-ink hover:bg-surface-muted"
                  >
                    <span>{category.name}</span>
                    <span className="text-meta text-ink-muted tabular-nums">{category.count}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <RadioGroup
              aria-label={categoryTitle}
              value={state.category ?? ANY}
              disabled={disabled}
              onValueChange={(value) =>
                onChange({ ...state, category: value === ANY ? null : value })
              }
              options={[
                { value: ANY, label: state.category ? 'Back to all categories' : 'All categories' },
                ...facets.categories.map((category) => ({
                  value: category.path,
                  label: (
                    <>
                      {category.name}
                      <Count value={category.count} />
                    </>
                  ),
                  disabled: category.count === 0,
                })),
              ]}
            />
          )}
        </Group>
      ) : null}

      {scope.age ? null : (
        <Group title="Age">
          <ul className="flex flex-col gap-3">
            {AGE_GROUPS.map((age) => {
              const count = facets.ageGroups.find((facet) => facet.value === age)?.count ?? 0;
              const checked = state.ages.includes(age);
              return (
                <li key={age}>
                  <Checkbox
                    id={`${id}-age-${age}`}
                    label={
                      <>
                        {AGE_GROUP_LABELS[age].label}
                        <Count value={count} />
                      </>
                    }
                    description={AGE_GROUP_LABELS[age].range}
                    checked={checked}
                    disabled={disabled || (count === 0 && !checked)}
                    onCheckedChange={(value) =>
                      onChange({
                        ...state,
                        ages:
                          value === true
                            ? [...state.ages, age]
                            : state.ages.filter((selected) => selected !== age),
                      })
                    }
                  />
                </li>
              );
            })}
          </ul>
        </Group>
      )}

      <Group title="Price">
        <RadioGroup
          aria-label="Price"
          value={presetId}
          disabled={disabled}
          onValueChange={(value) => {
            const range = PRICE_RANGES.find((r) => r.id === value);
            setPriceError(null);
            onChange({
              ...state,
              price: range ? { min: range.min, max: range.max } : null,
            });
          }}
          options={[
            { value: ANY, label: 'Any price' },
            ...PRICE_RANGES.map((range) => {
              const count = facets.priceRanges.find((facet) => facet.id === range.id)?.count ?? 0;
              return {
                value: range.id,
                label: (
                  <>
                    {range.label}
                    <Count value={count} />
                  </>
                ),
                disabled: count === 0 && presetId !== range.id,
              };
            }),
            ...(presetId === CUSTOM ? [{ value: CUSTOM, label: 'Your range' }] : []),
          ]}
        />
        <form onSubmit={applyCustomPrice} className="mt-4" noValidate>
          <p id={`${id}-price-hint`} className="text-meta text-ink-muted">
            Or set your own range in rupees
          </p>
          <div className="mt-2 flex items-end gap-2">
            <label className="flex min-w-0 flex-1 flex-col gap-1 text-meta text-ink">
              Min
              <input
                inputMode="numeric"
                value={minDraft}
                onChange={(event) => setMinDraft(event.target.value.replace(/[^\d]/g, ''))}
                aria-describedby={`${id}-price-hint`}
                aria-invalid={priceError ? true : undefined}
                disabled={disabled}
                className="h-11 w-full rounded-md border border-line-input bg-surface px-3 text-body text-ink focus:border-ink focus:outline-none"
              />
            </label>
            <label className="flex min-w-0 flex-1 flex-col gap-1 text-meta text-ink">
              Max
              <input
                inputMode="numeric"
                value={maxDraft}
                onChange={(event) => setMaxDraft(event.target.value.replace(/[^\d]/g, ''))}
                aria-describedby={`${id}-price-hint`}
                aria-invalid={priceError ? true : undefined}
                disabled={disabled}
                className="h-11 w-full rounded-md border border-line-input bg-surface px-3 text-body text-ink focus:border-ink focus:outline-none"
              />
            </label>
            <Button type="submit" variant="secondary" disabled={disabled}>
              Go
            </Button>
          </div>
          {priceError ? (
            <p role="alert" className="mt-2 text-meta text-danger">
              {priceError}
            </p>
          ) : null}
        </form>
      </Group>

      <Group title="Availability">
        <div className="flex flex-col gap-3">
          <Checkbox
            id={`${id}-stock`}
            label={
              <>
                In stock only
                <Count value={facets.inStock} />
              </>
            }
            checked={state.inStock}
            disabled={disabled || (facets.inStock === 0 && !state.inStock)}
            onCheckedChange={(value) => onChange({ ...state, inStock: value === true })}
          />
          <Checkbox
            id={`${id}-sale`}
            label={
              <>
                On sale
                <Count value={facets.onSale} />
              </>
            }
            checked={state.onSale}
            disabled={disabled || (facets.onSale === 0 && !state.onSale)}
            onCheckedChange={(value) => onChange({ ...state, onSale: value === true })}
          />
        </div>
      </Group>
    </div>
  );
}

/** Desktop: a sticky sidebar where every change applies straight away. */
export function FilterSidebar(
  props: Omit<FilterPanelProps, 'onChange' | 'disabled'> & {
    onApply: (next: ListingState) => void;
    pending?: boolean;
    className?: string;
  },
) {
  const { onApply, pending, className, ...panel } = props;
  return (
    <aside aria-label="Filters" className={cn('text-ink', className)}>
      <FilterPanel {...panel} onChange={onApply} disabled={pending} />
    </aside>
  );
}
