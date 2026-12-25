'use client';

import { CART_QUANTITY_MAX, type StoreProductDetail } from '@mm/contracts';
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
import { Check, CircleAlert, CircleCheck, MessageCircle, Ruler } from 'lucide-react';
import { useEffect, useRef, useState, useTransition, type RefObject } from 'react';
import { useCart } from '@/features/cart/components/cart-provider';
import { addToCart } from '@/features/cart/server/actions';
import { missingOptions, priceRange, valueState } from '../variant-selection';
import { useProductSelection } from './product-provider';

/**
 * Price, stock, options, quantity and the buying actions (docs/PLAN.md §5.4 PDP). Stock wording is
 * exact: "Only 3 left" appears only when that is true. Adding confirms with "Added", updates the
 * cart badge and opens the mini-cart; on phones a sticky bar keeps Add to cart in reach.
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
  const { showAdded } = useCart();
  const [quantity, setQuantity] = useState(1);
  const [adding, startAdding] = useTransition();
  const [justAdded, setJustAdded] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const optionsRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const buttonVisible = useInView(buttonRef);
  const { cheapest, varies } = priceRange(product.variants);
  const allSoldOut = product.variants.every((v) => !v.inStock);
  const missing = missingOptions(product.options, selection);
  const maxQuantity = Math.max(
    1,
    Math.min(variant?.fewLeft ?? CART_QUANTITY_MAX, CART_QUANTITY_MAX),
  );
  const soldOut = variant ? !variant.inStock : allSoldOut;

  useEffect(() => {
    if (!justAdded) return;
    const timer = window.setTimeout(() => setJustAdded(false), 1200);
    return () => window.clearTimeout(timer);
  }, [justAdded]);

  const add = () => {
    setProblem(null);
    if (!variant) {
      setProblem('Choose a ' + missing.join(' and ').toLowerCase() + ' first.');
      optionsRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      optionsRef.current?.querySelector<HTMLInputElement>('input:not(:disabled)')?.focus();
      return;
    }
    startAdding(async () => {
      const result = await addToCart({
        variantId: variant.id,
        quantity: Math.min(quantity, maxQuantity),
      });
      if (result.ok) {
        setJustAdded(true);
        showAdded(result.cart, variant.id);
      } else setProblem(result.error);
    });
  };
  const addLabel = soldOut ? 'Sold out' : justAdded ? 'Added' : 'Add to cart';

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

      <div ref={optionsRef} className="flex flex-col gap-5">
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
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <span aria-hidden className="text-small font-medium text-ink">
            Quantity
          </span>
          <QuantityStepper
            value={Math.min(quantity, maxQuantity)}
            onChange={setQuantity}
            max={maxQuantity}
            disabled={soldOut}
          />
        </div>
        <Button
          ref={buttonRef}
          size="lg"
          fullWidth
          loading={adding}
          loadingLabel="Adding to your cart"
          disabled={soldOut}
          aria-describedby={problem ? 'buy-problem' : undefined}
          leadingIcon={justAdded ? <Check /> : undefined}
          onClick={add}
        >
          {addLabel}
        </Button>
        {problem ? (
          <p
            id="buy-problem"
            role="alert"
            className="flex items-center gap-1.5 text-small text-danger"
          >
            <CircleAlert aria-hidden className="size-4 shrink-0" />
            {problem}
          </p>
        ) : null}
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

      {/* Phones: once the main button scrolls away, keep price and Add to cart in reach. */}
      <div
        aria-hidden={buttonVisible}
        className={cn(
          'fixed inset-x-0 bottom-0 z-[45] border-t border-line bg-surface/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-e2 backdrop-blur transition-transform duration-200 lg:hidden',
          buttonVisible ? 'pointer-events-none translate-y-full' : 'translate-y-0',
        )}
      >
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-meta text-ink-muted">{product.title}</p>
            <Price
              amountMinor={(variant ?? cheapest).priceMinor}
              compareAtMinor={(variant ?? cheapest).compareAtMinor}
              size="sm"
            />
          </div>
          <Button
            size="lg"
            loading={adding}
            disabled={soldOut}
            tabIndex={buttonVisible ? -1 : undefined}
            onClick={add}
          >
            {addLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Whether the element is on screen or still below it (true until measured: nothing flashes). */
function useInView(ref: RefObject<HTMLElement | null>): boolean {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const element = ref.current;
    if (!element || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(([entry]) => {
      // Scrolled past it (above the screen) is what shows the bar.
      setVisible(Boolean(entry?.isIntersecting) || (entry?.boundingClientRect.top ?? 0) > 0);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return visible;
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
