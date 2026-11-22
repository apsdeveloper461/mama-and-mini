'use client';

import { Field, Input, Switch } from '@mm/ui';
import { formatPKR } from '@mm/utils';
import Link from 'next/link';
import type { VariantDraft } from '../product-draft';

type Props = {
  variant: VariantDraft;
  index: number;
  /** "Size 2-3Y / Mint" for option variants; null for a product without options. */
  label: string | null;
  errors: Record<string, string>;
  fieldId: (path: string) => string;
  onChange: (patch: Partial<VariantDraft>) => void;
};

/** One sellable variant: SKU, price and sale, opening stock, and less-used details tucked away. */
export function VariantCard({ variant, index, label, errors, fieldId, onChange }: Props) {
  const path = (field: string) => `variants.${index}.${field}`;
  const error = (field: string) => errors[path(field)];
  const id = (field: string) => fieldId(path(field));
  const isNew = !variant.id;

  return (
    <div
      className={
        label
          ? 'rounded-md border border-line p-4 data-[inactive=true]:bg-surface-muted'
          : undefined
      }
      data-inactive={!variant.isActive}
    >
      {label ? (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <p className="font-medium text-ink">{label}</p>
          <Switch
            label="On sale in the store"
            checked={variant.isActive}
            onCheckedChange={(isActive) => onChange({ isActive })}
          />
        </div>
      ) : null}
      {error('optionValues') ? (
        <p className="mb-3 text-meta font-medium text-danger">{error('optionValues')}</p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Field id={id('sku')} label="SKU" error={error('sku')} required>
          <Input
            value={variant.sku}
            onChange={(e) => onChange({ sku: e.target.value.toUpperCase() })}
            spellCheck={false}
            autoCapitalize="characters"
            density="compact"
          />
        </Field>
        <Field id={id('priceMinor')} label="Price (Rs)" error={error('priceMinor')} required>
          <Input
            value={variant.price}
            onChange={(e) => onChange({ price: e.target.value })}
            inputMode="decimal"
            density="compact"
          />
        </Field>
        <Field
          id={id('salePriceMinor')}
          label="Sale price (Rs)"
          optional
          error={error('salePriceMinor')}
        >
          <Input
            value={variant.salePrice}
            onChange={(e) => onChange({ salePrice: e.target.value })}
            inputMode="decimal"
            density="compact"
          />
        </Field>
        {isNew ? (
          <Field
            id={id('initialStock')}
            label="Opening stock"
            hint="Later changes go through Inventory."
            error={error('initialStock')}
          >
            <Input
              value={variant.initialStock}
              onChange={(e) => onChange({ initialStock: e.target.value })}
              inputMode="numeric"
              density="compact"
            />
          </Field>
        ) : (
          <div className="flex flex-col gap-1">
            <p className="text-small font-medium text-ink">Stock</p>
            <p className="flex min-h-10 items-center text-body text-ink tabular-nums">
              {variant.stockOnHand} on hand
            </p>
            <Link
              href={`/inventory?q=${encodeURIComponent(variant.sku)}`}
              className="text-meta text-link underline underline-offset-4 hover:text-ink"
            >
              Change it in Inventory
            </Link>
          </div>
        )}
      </div>
      <details className="mt-3 group">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-small font-medium text-link underline underline-offset-4">
          Sale dates, weight and more
        </summary>
        <div className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Field id={id('saleStartsAt')} label="Sale starts" optional error={error('saleStartsAt')}>
            <Input
              type="datetime-local"
              value={variant.saleStartsAt}
              onChange={(e) => onChange({ saleStartsAt: e.target.value })}
              density="compact"
            />
          </Field>
          <Field id={id('saleEndsAt')} label="Sale ends" optional error={error('saleEndsAt')}>
            <Input
              type="datetime-local"
              value={variant.saleEndsAt}
              onChange={(e) => onChange({ saleEndsAt: e.target.value })}
              density="compact"
            />
          </Field>
          <Field
            id={id('lowStockThreshold')}
            label="Low-stock alert at"
            error={error('lowStockThreshold')}
          >
            <Input
              value={variant.lowStockThreshold}
              onChange={(e) => onChange({ lowStockThreshold: e.target.value })}
              inputMode="numeric"
              density="compact"
            />
          </Field>
          <Field id={id('weightGrams')} label="Weight (g)" optional error={error('weightGrams')}>
            <Input
              value={variant.weightGrams}
              onChange={(e) => onChange({ weightGrams: e.target.value })}
              inputMode="numeric"
              density="compact"
            />
          </Field>
          <Field id={id('barcode')} label="Barcode" optional error={error('barcode')}>
            <Input
              value={variant.barcode}
              onChange={(e) => onChange({ barcode: e.target.value })}
              density="compact"
            />
          </Field>
        </div>
      </details>
      {!label && variant.salePrice && variant.price ? (
        <p className="mt-2 text-meta text-ink-muted">
          Customers see {formatPKR(Math.round(Number(variant.salePrice) * 100) || 0)} instead of{' '}
          {formatPKR(Math.round(Number(variant.price) * 100) || 0)}.
        </p>
      ) : null}
    </div>
  );
}
