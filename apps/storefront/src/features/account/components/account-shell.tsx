import { cn } from '@mm/ui/server';
import { Heart, LayoutGrid, MapPin, Package, Star, UserRound } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

const SECTIONS = [
  { href: '/account', label: 'Overview', icon: LayoutGrid },
  { href: '/account/orders', label: 'Orders', icon: Package },
  { href: '/account/reviews', label: 'Reviews', icon: Star },
  { href: '/account/addresses', label: 'Addresses', icon: MapPin },
  { href: '/account/wishlist', label: 'Wishlist', icon: Heart },
  { href: '/account/profile', label: 'Profile', icon: UserRound },
] as const;

export type AccountSection = (typeof SECTIONS)[number]['href'];

/** Signed-in account pages: a section menu (a scrolling row on phones) beside the content. */
export function AccountShell({
  active,
  title,
  description,
  actions,
  children,
}: {
  active: AccountSection;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="container-page py-8 md:py-12">
      <div className="grid gap-6 lg:grid-cols-[13rem_1fr] lg:gap-10">
        <nav
          aria-label="Your account"
          className="no-scrollbar -mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0"
        >
          <ul className="flex min-w-max gap-2 lg:min-w-0 lg:flex-col lg:gap-1">
            {SECTIONS.map(({ href, label, icon: Icon }) => {
              const current = href === active;
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={current ? 'page' : undefined}
                    className={cn(
                      'flex min-h-11 items-center gap-2.5 rounded-full px-4 text-small font-medium lg:rounded-md',
                      current
                        ? 'bg-ink text-inverse'
                        : 'border border-line-strong bg-surface text-ink hover:border-ink lg:border-transparent lg:bg-transparent lg:hover:bg-surface-muted',
                    )}
                  >
                    <Icon aria-hidden className="size-4" />
                    {label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="min-w-0">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-h1 font-extrabold text-ink">{title}</h1>
              {description ? (
                <div className="mt-1 text-small text-ink-muted">{description}</div>
              ) : null}
            </div>
            {actions}
          </div>
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </div>
  );
}
