'use client';

import { IconButton, cn } from '@mm/ui';
import { Heart, Search, ShoppingBag, User } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { SearchBox } from '@/features/catalog/components/search-box';
import { useHideOnScroll } from '@/hooks/use-hide-on-scroll';
import type { NavCategory } from '@/lib/site';
import { Logo } from './logo';
import { MegaMenu } from './mega-menu';
import { MobileNav } from './mobile-nav';

/**
 * Sticky header (docs/PLAN.md §5.4): hides on scroll-down, returns on scroll-up, never hides on
 * checkout or while focus is inside it. Search and cart stay one tap away at every size.
 */
export function SiteHeader({
  categories,
  whatsappHref,
}: {
  categories: NavCategory[];
  whatsappHref: string | null;
}) {
  const pathname = usePathname();
  const pinned = pathname.startsWith('/checkout');
  const hidden = useHideOnScroll() && !pinned;

  return (
    <header
      className={cn(
        'sticky top-0 z-40 border-b border-line bg-canvas/95 backdrop-blur supports-[backdrop-filter]:bg-canvas/85',
        'transition-transform duration-300 ease-enter focus-within:translate-y-0',
        hidden && '-translate-y-full',
      )}
    >
      <div className="container-page flex h-16 items-center gap-2 lg:h-20 lg:gap-6">
        <div className="flex flex-1 items-center gap-1 lg:flex-none">
          <MobileNav categories={categories} whatsappHref={whatsappHref} />
          <Logo className="hidden sm:inline-flex lg:hidden" />
        </div>

        <Logo className="sm:hidden" />
        <Logo tagline className="hidden lg:inline-flex" />

        <SearchBox id="header-search" className="mx-auto hidden w-full max-w-xl md:flex" />

        <nav
          aria-label="Your account"
          className="flex flex-1 items-center justify-end gap-1 lg:flex-none"
        >
          <IconButton label="Search" asChild className="md:hidden">
            <Link href="/search">
              <Search />
            </Link>
          </IconButton>
          <IconButton label="Your account" asChild className="hidden md:inline-flex">
            <Link href="/account">
              <User />
            </Link>
          </IconButton>
          <IconButton label="Wishlist" asChild className="hidden md:inline-flex">
            <Link href="/account/wishlist">
              <Heart />
            </Link>
          </IconButton>
          <IconButton label="Cart" asChild>
            <Link href="/cart">
              <ShoppingBag />
            </Link>
          </IconButton>
        </nav>
      </div>
      <MegaMenu categories={categories} />
    </header>
  );
}
