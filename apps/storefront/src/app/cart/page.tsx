import { EmptyState } from '@mm/ui/server';
import type { Metadata } from 'next';
import Link from 'next/link';
import { HeartDoodle } from '@/components/decor/doodles';
import { RiseText } from '@/components/motion/rise-text';
import { CartView } from '@/features/cart/components/cart-view';
import { readCart } from '@/features/cart/server/cart-session';
import { ProductRow } from '@/features/catalog/components/product-row';
import { whatsappHref } from '@/lib/site';
import { getHome } from '@/lib/store-data';

export const metadata: Metadata = { title: 'Your cart', robots: { index: false, follow: false } };

/** Always fresh: the cart is personal and its prices and stock are checked on every visit. */
export default async function CartPage() {
  const cart = await readCart();

  if (!cart || cart.lines.length === 0) {
    const home = await getHome();
    const ideas = home.bestsellers.length > 0 ? home.bestsellers : home.newArrivals;
    return (
      <>
        <div className="container-page py-12">
          <h1 className="sr-only">Your cart</h1>
          <EmptyState
            illustration={<HeartDoodle className="size-14" />}
            title="Your cart is waiting for something lovely"
            description="Have a look around: little treats for Mini, helpers for home and something for Mama too."
            action={
              <Link
                href="/"
                className="inline-flex min-h-11 items-center rounded-full bg-action px-6 text-body font-semibold text-action-ink hover:bg-action-hover"
              >
                Start shopping
              </Link>
            }
          />
        </div>
        <ProductRow id="cart-ideas-heading" title="Moms are loving these" products={ideas} />
      </>
    );
  }

  return (
    <div className="container-wide pt-6 pb-16">
      <p className="label-mono text-ink-muted">
        {cart.itemCount} {cart.itemCount === 1 ? 'item' : 'items'} · Cash on delivery
      </p>
      <h1 className="mt-1 overflow-clip pb-1 font-display font-extrabold text-[clamp(2.25rem,6vw,4.5rem)] leading-[1.02] text-ink">
        <RiseText text="Your cart" />
      </h1>
      <div className="mt-6">
        <CartView initial={cart} whatsappBase={whatsappHref()} />
      </div>
    </div>
  );
}
