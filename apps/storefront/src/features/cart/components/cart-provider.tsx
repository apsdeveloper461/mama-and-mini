'use client';

import type { StoreCart } from '@mm/contracts';
import { Button, Price, Sheet, SheetContent } from '@mm/ui';
import { CircleCheck, ImageOff } from 'lucide-react';
import Link from 'next/link';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { currentCart } from '../server/actions';

type CartContextValue = {
  /** Units in the cart; null until it has been loaded. */
  count: number | null;
  /** After any change made elsewhere on the page (cart page, buy box). */
  update: (cart: StoreCart) => void;
  /** After adding: update the badge and show the mini-cart. */
  showAdded: (cart: StoreCart, variantId: string) => void;
};

const CartContext = createContext<CartContextValue | null>(null);

/**
 * Keeps the header's cart count current and shows the mini-cart after an item is added
 * (docs/PLAN.md §5.4 Cart). The cart is loaded after the page appears, so cached pages stay cached.
 */
export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<StoreCart | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [added, setAdded] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    let current = true;
    void currentCart()
      .then((result) => {
        if (current) setCart(result);
      })
      .finally(() => {
        if (current) setLoaded(true);
      });
    return () => {
      current = false;
    };
  }, []);

  const update = useCallback((next: StoreCart) => {
    setCart(next);
    setLoaded(true);
  }, []);
  const showAdded = useCallback((next: StoreCart, variantId: string) => {
    setCart(next);
    setLoaded(true);
    setAdded(variantId);
    setAnnouncement(
      `Added to your cart. ${next.itemCount} ${next.itemCount === 1 ? 'item' : 'items'} in your cart.`,
    );
  }, []);

  const value = useMemo(
    () => ({ count: loaded ? (cart?.itemCount ?? 0) : null, update, showAdded }),
    [loaded, cart, update, showAdded],
  );

  return (
    <CartContext.Provider value={value}>
      {children}
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      <MiniCart
        cart={cart}
        addedVariantId={added}
        onOpenChange={(open) => {
          if (!open) setAdded(null);
        }}
      />
    </CartContext.Provider>
  );
}

export function useCart(): CartContextValue {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart must be used inside <CartProvider>');
  return context;
}

/** "Added to your cart": the item, the cart's total and the way on (bottom sheet on phones). */
function MiniCart({
  cart,
  addedVariantId,
  onOpenChange,
}: {
  cart: StoreCart | null;
  addedVariantId: string | null;
  onOpenChange: (open: boolean) => void;
}) {
  const line = cart?.lines.find((candidate) => candidate.variantId === addedVariantId);
  const open = Boolean(cart && line);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {cart && line ? (
        <SheetContent
          side="bottom"
          title="Added to your cart"
          className="md:inset-x-auto md:top-0 md:right-0 md:h-dvh md:max-h-none md:w-[min(420px,100vw)] md:rounded-none"
          footer={
            <div className="flex flex-col gap-2">
              <Button asChild size="lg" fullWidth>
                <Link href="/cart" onClick={() => onOpenChange(false)}>
                  View cart
                </Link>
              </Button>
              <Button variant="ghost" fullWidth onClick={() => onOpenChange(false)}>
                Keep shopping
              </Button>
            </div>
          }
        >
          <p className="mb-4 flex items-center gap-2 text-small font-medium text-success">
            <CircleCheck aria-hidden className="size-5" />
            {line.title} is in your cart.
          </p>
          <div className="flex gap-3">
            {line.imageUrl ? (
              // A small rendition chosen by the API.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={line.imageUrl}
                alt=""
                width={80}
                height={80}
                className="size-20 shrink-0 rounded-md bg-canvas object-cover"
              />
            ) : (
              <span
                aria-hidden
                className="grid size-20 shrink-0 place-items-center rounded-md bg-surface-muted text-ink-subtle"
              >
                <ImageOff className="size-6" strokeWidth={1.5} />
              </span>
            )}
            <div className="min-w-0">
              <p className="font-medium text-ink">{line.title}</p>
              {line.variantTitle ? (
                <p className="text-meta text-ink-muted">{line.variantTitle}</p>
              ) : null}
              <p className="mt-1 text-small text-ink-muted">Quantity in cart: {line.quantity}</p>
              <Price
                amountMinor={line.unitPriceMinor}
                compareAtMinor={line.compareAtMinor}
                size="sm"
                className="mt-1"
              />
            </div>
          </div>
          <div className="mt-5 flex items-center justify-between border-t border-line pt-4 text-small">
            <span className="text-ink-muted">
              {cart.itemCount} {cart.itemCount === 1 ? 'item' : 'items'} in your cart
            </span>
            <span className="font-semibold text-ink tabular-nums">
              <Price amountMinor={cart.subtotalMinor} size="sm" />
            </span>
          </div>
        </SheetContent>
      ) : null}
    </Sheet>
  );
}
