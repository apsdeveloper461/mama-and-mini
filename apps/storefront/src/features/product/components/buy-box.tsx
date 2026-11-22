'use client';

import type { StoreProductDetail } from '@mm/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
  Price,
  QuantityStepper,
  cn,
} from '@mm/ui';
import { CircleAlert, CircleCheck, MessageCircle, Ruler } from 'lucide-react';
import { useState } from 'react';
import { missingOptions, priceRange, valueState } from '../variant-selection';
import { useProductSelection } from './product-provider';

const MAX_QUANTITY = 10;

/**
 * Price, stock, options, quantity and the buying actions (docs/PLAN.md §5.4 PDP). Stock wording is
 * exact: "Only 3 left" appears only when that is true. Ordering switches on with the cart; until
 * then the button says so plainly and WhatsApp is the way to order.
 */
export function BuyBox({
  whatsappBase,
  productUrl,
}: {
  /** wa.me link without a message, the contact page in previews, or null when not staffed. */
  whatsappBase: string | null;
  productUrl: string;
}) {
  const { product, selection, choose, variant } = useProductSelection();
  const [quantity, setQuantity] = useState(1);
  const { cheapest, varies } = priceRange(product.variants);
  const allSoldOut = product.variants.every((v) => !v.inStock);
  const missing = missingOptions(product.options, selection);

  const message = `Assalam-o-Alaikum! I'd like to ask about ${product.title}${
    variant && variant.title !== 'Default' ? ` (${variant.title})` : ''
  }: ${productUrl}`;
  const whatsapp = whatsappBase?.startsWith('https://wa.me/')
    ? `${whatsappBase}?text=${encodeURIComponent(message)}`
    : whatsappBase;

  return (
    <div className="flex flex-col gap-5">
      <div>
        {variant ? (
          <Price
            amountMinor={variant.priceMinor}
            compareAtMinor={variant.compareAtMinor}
            size="lg"
            showSaving
          />
        ) : (
          <div className="flex items-baseline gap-2">
            {varies ? <span className="text-small text-ink-muted">From</span> : null}
            <Price
              amountMinor={cheapest.priceMinor}
              compareAtMinor={cheapest.compareAtMinor}
              size="lg"
            />
          </div>
        )}
        <StockLine
          state={
            variant
              ? variant.inStock
                ? variant.fewLeft
                  ? { tone: 'few', text: `Only ${variant.fewLeft} left` }
                  : { tone: 'in', text: 'In stock' }
                : { tone: 'out', text: 'Out of stock' }
              : allSoldOut
                ? { tone: 'out', text: 'Out of stock' }
                : null
          }
        />
      </div>

      {product.options.map((option) => (
        <OptionPicker
          key={option.name}
          name={option.name}
          values={option.values}
          chosen={selection[option.name]}
          onChoose={(value) => choose(option.name, value)}
          state={(value) =>
            valueState(product.options, product.variants, selection, option.name, value)
          }
          sizeChart={/size/i.test(option.name) ? product.sizeChart : null}
        />
      ))}

      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <span aria-hidden className="text-small font-medium text-ink">
            Quantity
          </span>
          <QuantityStepper value={quantity} onChange={setQuantity} max={MAX_QUANTITY} />
        </div>
        <Button size="lg" fullWidth disabled aria-describedby="ordering-note">
          Add to cart
        </Button>
        <p id="ordering-note" className="text-meta text-ink-muted">
          {missing.length > 0 && !allSoldOut
            ? `Choose a ${missing.join(' and ').toLowerCase()} first. `
            : ''}
          Online ordering opens soon{whatsapp ? '; until then, order on WhatsApp.' : '.'}
        </p>
        {whatsapp ? (
          <Button asChild variant="whatsapp" size="lg" fullWidth leadingIcon={<MessageCircle />}>
            <a
              href={whatsapp}
              target={whatsapp.startsWith('http') ? '_blank' : undefined}
              rel="noopener"
            >
              Ask about this product on WhatsApp
            </a>
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function StockLine({ state }: { state: { tone: 'in' | 'few' | 'out'; text: string } | null }) {
  return (
    <p className="mt-2 flex min-h-6 items-center gap-1.5 text-small font-medium" aria-live="polite">
      {state ? (
        <>
          {state.tone === 'in' ? (
            <CircleCheck aria-hidden className="size-4 text-success" />
          ) : (
            <CircleAlert
              aria-hidden
              className={cn('size-4', state.tone === 'out' ? 'text-danger' : 'text-warning')}
            />
          )}
          <span
            className={cn(
              state.tone === 'in' && 'text-success',
              state.tone === 'few' && 'text-warning',
              state.tone === 'out' && 'text-danger',
            )}
          >
            {state.text}
          </span>
        </>
      ) : null}
    </p>
  );
}

/** Native radios styled as chips: arrow keys, labels and form semantics come for free. */
function OptionPicker({
  name,
  values,
  chosen,
  onChoose,
  state,
  sizeChart,
}: {
  name: string;
  values: string[];
  chosen: string | undefined;
  onChoose: (value: string) => void;
  state: (value: string) => 'available' | 'sold-out' | 'unavailable';
  sizeChart: StoreProductDetail['sizeChart'];
}) {
  const soldOut = values.some((value) => state(value) === 'sold-out');
  const unavailable = values.some((value) => state(value) === 'unavailable');
  return (
    <fieldset>
      <div className="flex items-center justify-between gap-3">
        <legend className="text-small font-medium text-ink">
          {name}
          {chosen ? <span className="font-normal text-ink-muted">: {chosen}</span> : null}
        </legend>
        {sizeChart ? <SizeChart chart={sizeChart} /> : null}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {values.map((value) => {
          const status = state(value);
          return (
            <label key={value} className="relative">
              <input
                type="radio"
                name={`option-${name}`}
                value={value}
                checked={chosen === value}
                disabled={status === 'unavailable'}
                onChange={() => onChoose(value)}
                className="peer sr-only"
              />
              <span
                className={cn(
                  'inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-full border-[1.5px] border-line-strong bg-surface px-4 text-small font-medium text-ink',
                  'peer-hover:border-ink peer-focus-visible:ring-2 peer-focus-visible:ring-ink peer-focus-visible:ring-offset-2',
                  'peer-checked:border-ink peer-checked:bg-ink peer-checked:text-inverse',
                  status === 'sold-out' && 'text-ink-muted line-through decoration-1',
                  status === 'unavailable' &&
                    'cursor-not-allowed border-dashed text-ink-subtle peer-hover:border-line-strong',
                )}
              >
                {value}
                {status === 'sold-out' ? <span className="sr-only"> (sold out)</span> : null}
                {status === 'unavailable' ? (
                  <span className="sr-only"> (not available with your other choices)</span>
                ) : null}
              </span>
            </label>
          );
        })}
      </div>
      {soldOut || unavailable ? (
        <p className="mt-2 text-meta text-ink-muted">
          {[
            soldOut ? 'Crossed-out choices are sold out.' : null,
            unavailable ? "Dashed ones don't come with what you've picked." : null,
          ]
            .filter(Boolean)
            .join(' ')}
        </p>
      ) : null}
    </fieldset>
  );
}

function SizeChart({ chart }: { chart: NonNullable<StoreProductDetail['sizeChart']> }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="link" size="sm" leadingIcon={<Ruler />}>
          Size chart
        </Button>
      </DialogTrigger>
      <DialogContent size="md">
        <DialogTitle>Size chart</DialogTitle>
        <DialogDescription>Measurements to help you choose.</DialogDescription>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-small">
            <thead>
              <tr>
                {chart.columns.map((column) => (
                  <th
                    key={column}
                    scope="col"
                    className="border-b border-line px-3 py-2 text-left font-semibold"
                  >
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {chart.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex} className="border-b border-line px-3 py-2 text-ink">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DialogContent>
    </Dialog>
  );
}
