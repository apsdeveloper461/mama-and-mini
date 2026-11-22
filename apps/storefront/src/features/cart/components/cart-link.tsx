'use client';

import { IconButton } from '@mm/ui';
import { ShoppingBag } from 'lucide-react';
import Link from 'next/link';
import { useCart } from './cart-provider';

/** The header cart button with a count badge. */
export function CartLink() {
  const { count } = useCart();
  const label = count ? `Cart, ${count} ${count === 1 ? 'item' : 'items'}` : 'Cart';
  return (
    <IconButton label={label} asChild className="relative">
      <Link href="/cart">
        <ShoppingBag />
        {count ? (
          <span
            aria-hidden
            className="absolute top-0.5 right-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-action px-1 text-[0.6875rem] leading-none font-semibold text-action-ink tabular-nums"
          >
            {count > 99 ? '99+' : count}
          </span>
        ) : null}
      </Link>
    </IconButton>
  );
}
