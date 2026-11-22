'use client';

import type { CheckoutQuote } from '@mm/contracts';
import { Button, Input } from '@mm/ui';
import { formatPKR } from '@mm/utils';
import { CircleAlert, Tag, X } from 'lucide-react';
import { useState, useTransition, type FormEvent } from 'react';
import { applyPromo, removePromo } from '../server/actions';

/**
 * The promo code box in the order summary (docs/PLAN.md §5.4, §6.5). The API checks the code;
 * this only shows what it said. A code that stops applying stays on, with the reason below it.
 */
export function PromoField({
  quote,
  cityId,
  error: placeError,
  onQuote,
}: {
  quote: CheckoutQuote;
  cityId: string | null;
  /** A problem found while placing the order (e.g. this phone already used it). */
  error?: string;
  onQuote: (quote: CheckoutQuote) => void;
}) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const promo = quote.promo;

  const apply = (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setError(null);
    if (!code.trim()) {
      setError('Enter a code');
      return;
    }
    startTransition(async () => {
      const result = await applyPromo(code, cityId);
      if (result.ok) {
        onQuote(result.quote);
        setCode('');
        setOpen(false);
      } else {
        setError(result.error);
      }
    });
  };

  const remove = () => {
    setError(null);
    startTransition(async () => {
      const result = await removePromo(cityId);
      if (result.ok) onQuote(result.quote);
      else setError(result.error);
    });
  };

  if (promo) {
    const problem = placeError ?? promo.problem;
    return (
      <div className="mt-4 rounded-md border border-line bg-surface-muted p-3" aria-live="polite">
        <div className="flex items-start gap-2">
          <Tag aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
          <div className="min-w-0 flex-1 text-small">
            <p className="font-semibold text-ink">
              {promo.code}
              {!problem && promo.discountMinor > 0 ? (
                <span className="font-normal text-success">
                  {' '}
                  · {formatPKR(promo.discountMinor)} off
                </span>
              ) : null}
              {!problem && promo.freeDelivery && promo.discountMinor === 0 ? (
                <span className="font-normal text-success"> · free delivery</span>
              ) : null}
            </p>
            {promo.summary ? <p className="text-meta text-ink-muted">{promo.summary}</p> : null}
          </div>
          <button
            type="button"
            onClick={remove}
            disabled={pending}
            aria-label={`Remove code ${promo.code}`}
            className="grid size-9 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-surface hover:text-ink"
          >
            <X aria-hidden className="size-4" />
          </button>
        </div>
        {problem ? (
          <p id="co-promoCode" className="mt-2 flex gap-1.5 text-meta font-medium text-danger">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {problem}
          </p>
        ) : null}
        {error ? <p className="mt-2 text-meta font-medium text-danger">{error}</p> : null}
      </div>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-4 inline-flex min-h-11 items-center gap-2 text-small font-medium text-link underline underline-offset-4"
      >
        <Tag aria-hidden className="size-4" />
        Have a promo code?
      </button>
    );
  }

  return (
    // Its own form, so Enter applies the code instead of placing the order.
    <form onSubmit={apply} noValidate className="mt-4">
      <label htmlFor="co-promoCode" className="text-small font-medium text-ink">
        Promo code
      </label>
      <div className="mt-1 flex gap-2">
        <Input
          id="co-promoCode"
          value={code}
          onChange={(event) => {
            setCode(event.target.value);
            setError(null);
          }}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          maxLength={40}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'co-promoCode-error' : undefined}
          className="uppercase"
          autoFocus
        />
        <Button type="submit" variant="secondary" loading={pending} loadingLabel="Checking…">
          Apply
        </Button>
      </div>
      {error ? (
        <p id="co-promoCode-error" className="mt-1 text-meta font-medium text-danger">
          {error}
        </p>
      ) : null}
    </form>
  );
}
