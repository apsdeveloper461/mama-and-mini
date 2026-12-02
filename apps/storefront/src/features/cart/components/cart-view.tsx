'use client';

import type { StoreCart, StoreCartLine } from '@mm/contracts';
import { Alert, Button, Price, QuantityStepper, cn, notify } from '@mm/ui';
import { formatPKR } from '@mm/utils';
import {
  ArrowRight,
  Banknote,
  ImageOff,
  MessageCircle,
  PackageCheck,
  PhoneCall,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { addToCart, removeCartLine, updateCartLine } from '../server/actions';
import { useCart } from './cart-provider';

/**
 * The cart page (docs/PLAN.md §5.4 Cart): today's prices, stock checked on every load, quantities
 * that can't exceed what's left, items that stopped being sold set apart, and removal with Undo.
 */
export function CartView({
  initial,
  whatsappBase,
}: {
  initial: StoreCart;
  /** wa.me link without a message, the contact page in previews, or null when not staffed. */
  whatsappBase: string | null;
}) {
  const [cart, setCart] = useState(initial);
  const { update } = useCart();
  const [pending, startTransition] = useTransition();
  const [busyLine, setBusyLine] = useState<string | null>(null);

  const apply = (
    variantId: string,
    change: () => ReturnType<typeof updateCartLine>,
    done?: () => void,
  ) => {
    setBusyLine(variantId);
    startTransition(async () => {
      const result = await change();
      setBusyLine(null);
      if (result.ok) {
        setCart(result.cart);
        update(result.cart);
        done?.();
      } else notify.error(result.error);
    });
  };

  const remove = (line: StoreCartLine) =>
    apply(
      line.variantId,
      () => removeCartLine(line.variantId),
      () =>
        notify.success(`${line.title} removed`, {
          action: {
            label: 'Undo',
            onClick: () =>
              apply(line.variantId, () =>
                addToCart({ variantId: line.variantId, quantity: Math.min(line.quantity, 10) }),
              ),
          },
          duration: 5000,
        }),
    );

  const buyable = cart.lines.filter((line) => line.status !== 'unavailable');
  const gone = cart.lines.filter((line) => line.status === 'unavailable');

  if (cart.lines.length === 0) {
    return (
      <div className="py-10 text-center">
        <p className="text-body text-ink-muted">Your cart is empty now.</p>
        <Button asChild variant="secondary" className="mt-4">
          <Link href="/">Keep shopping</Link>
        </Button>
      </div>
    );
  }

  const message = [
    "Assalam-o-Alaikum! I'd like to order:",
    ...buyable.map(
      (line) =>
        `- ${Math.min(line.quantity, line.available)} × ${line.title}${
          line.variantTitle ? ` (${line.variantTitle})` : ''
        } at ${formatPKR(line.unitPriceMinor)}`,
    ),
    `Subtotal: ${formatPKR(cart.subtotalMinor)}`,
  ].join('\n');
  const whatsapp = whatsappBase?.startsWith('https://wa.me/')
    ? `${whatsappBase}?text=${encodeURIComponent(message)}`
    : whatsappBase;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)] lg:gap-12">
      <div>
        {cart.hasIssues ? (
          <Alert tone="info" className="mb-4">
            Some items changed since you added them. We&apos;ve marked what&apos;s different below.
          </Alert>
        ) : null}
        <ul className="flex flex-col gap-3" aria-busy={pending}>
          {buyable.map((line) => (
            <CartLineRow
              key={line.variantId}
              line={line}
              busy={busyLine === line.variantId}
              onQuantity={(quantity) =>
                apply(line.variantId, () => updateCartLine(line.variantId, quantity))
              }
              onRemove={() => remove(line)}
            />
          ))}
        </ul>

        {gone.length > 0 ? (
          <section aria-labelledby="unavailable-title" className="mt-8">
            <h2 id="unavailable-title" className="text-h3 font-semibold text-ink">
              No longer available
            </h2>
            <p className="mt-1 text-small text-ink-muted">
              These sold out or were taken off sale, so they aren&apos;t in your total.
            </p>
            <ul className="mt-3 flex flex-col gap-3">
              {gone.map((line) => (
                <CartLineRow
                  key={line.variantId}
                  line={line}
                  busy={busyLine === line.variantId}
                  onRemove={() => remove(line)}
                />
              ))}
            </ul>
          </section>
        ) : null}
      </div>

      <aside aria-labelledby="summary-title" className="lg:sticky lg:top-24 lg:self-start">
        <div className="rounded-xl border border-line bg-surface p-5 shadow-e1 lg:p-6">
          <h2 id="summary-title" className="font-display font-extrabold text-h2 text-ink">
            Order summary
          </h2>
          <dl className="mt-4 flex flex-col gap-2 text-small">
            <div className="flex justify-between gap-4">
              <dt className="text-ink-muted">
                Subtotal ({cart.itemCount} {cart.itemCount === 1 ? 'item' : 'items'})
              </dt>
              <dd className="font-medium text-ink tabular-nums">{formatPKR(cart.subtotalMinor)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-ink-muted">Delivery</dt>
              <dd className="text-ink">Worked out at checkout</dd>
            </div>
          </dl>
          {cart.hasIssues ? (
            <p id="checkout-note" className="mt-4 text-meta text-ink-muted">
              Please update the marked items first: an order can only include what&apos;s in stock.
            </p>
          ) : null}
          <Button
            asChild
            size="lg"
            fullWidth
            className="mt-5"
            aria-describedby={cart.hasIssues ? 'checkout-note' : undefined}
          >
            <Link href="/checkout">
              Checkout · {formatPKR(cart.subtotalMinor)}
              <ArrowRight aria-hidden />
            </Link>
          </Button>
          <p className="mt-2 text-center text-meta text-ink-muted">
            Cash on delivery. Delivery fee added at checkout.
          </p>
          {whatsapp ? (
            <Button
              asChild
              variant="whatsapp"
              size="lg"
              fullWidth
              className="mt-3"
              leadingIcon={<MessageCircle />}
            >
              <a
                href={whatsapp}
                target={whatsapp.startsWith('http') ? '_blank' : undefined}
                rel="noopener"
              >
                Prefer WhatsApp? Order there
              </a>
            </Button>
          ) : null}
          {/* What happens next, so paying on delivery feels safe. */}
          <ul className="mt-5 flex flex-col gap-2.5 border-t border-line pt-5 text-small text-ink">
            <li className="flex items-start gap-2.5">
              <Banknote aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
              Pay in cash when it arrives. No card needed.
            </li>
            <li className="flex items-start gap-2.5">
              <PhoneCall aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
              We call or WhatsApp you to confirm before we pack.
            </li>
            <li className="flex items-start gap-2.5">
              <PackageCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
              Packed with care and sent to your door.
            </li>
          </ul>
          <p className="mt-5 text-center text-small">
            <Link href="/" className="text-link underline underline-offset-4">
              Keep shopping
            </Link>
          </p>
        </div>
      </aside>
    </div>
  );
}

function CartLineRow({
  line,
  busy,
  onQuantity,
  onRemove,
}: {
  line: StoreCartLine;
  busy: boolean;
  onQuantity?: (quantity: number) => void;
  onRemove: () => void;
}) {
  const unavailable = line.status === 'unavailable';
  return (
    <li
      className={cn(
        'group flex gap-4 rounded-xl border border-line bg-surface p-3 transition-[box-shadow,opacity] duration-200 hover:shadow-e1 sm:p-4',
        busy && 'opacity-60',
      )}
    >
      <Link
        href={`/p/${line.slug}`}
        tabIndex={-1}
        aria-hidden
        className="shrink-0 overflow-hidden rounded-lg"
      >
        {line.imageUrl ? (
          // A small rendition chosen by the API.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={line.imageUrl}
            alt=""
            width={96}
            height={96}
            className={cn(
              'size-20 bg-canvas object-cover transition-transform duration-500 ease-enter group-hover:scale-105 sm:size-24',
              unavailable && 'opacity-60',
            )}
          />
        ) : (
          <span className="grid size-20 place-items-center bg-surface-muted text-ink-subtle sm:size-24">
            <ImageOff className="size-6" strokeWidth={1.5} />
          </span>
        )}
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <Link
              href={`/p/${line.slug}`}
              className="font-display font-extrabold text-lg text-ink underline-offset-4 hover:underline"
            >
              {line.title}
            </Link>
            {line.variantTitle ? (
              <p className="text-meta text-ink-muted">{line.variantTitle}</p>
            ) : null}
          </div>
          {unavailable ? null : (
            <span className="shrink-0 text-small font-semibold text-ink tabular-nums">
              {formatPKR(line.lineTotalMinor)}
            </span>
          )}
        </div>
        {unavailable ? null : (
          <Price amountMinor={line.unitPriceMinor} compareAtMinor={line.compareAtMinor} size="sm" />
        )}
        {line.status === 'reduced' ? (
          <p className="text-small text-warning" role="status">
            Only {line.available} left, so your total counts {line.available}.
          </p>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {onQuantity && !unavailable ? (
            <QuantityStepper
              label={`Quantity of ${line.title}`}
              value={Math.min(line.quantity, line.available)}
              max={line.available}
              disabled={busy}
              onChange={(quantity) => {
                if (quantity !== line.quantity) onQuantity(quantity);
              }}
            />
          ) : (
            <span />
          )}
          <Button
            variant="ghost"
            size="sm"
            leadingIcon={<Trash2 />}
            onClick={onRemove}
            disabled={busy}
            aria-label={`Remove ${line.title}${line.variantTitle ? `, ${line.variantTitle}` : ''}`}
          >
            Remove
          </Button>
        </div>
      </div>
    </li>
  );
}
