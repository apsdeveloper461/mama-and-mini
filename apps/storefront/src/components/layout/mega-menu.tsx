'use client';

import { cn } from '@mm/ui';
import { ChevronDown, Truck } from 'lucide-react';
import Link from 'next/link';
import { NavigationMenu } from 'radix-ui';
import { AGE_LINKS, DEAL_LINKS, type NavCategory } from '@/lib/site';

const audienceTint: Record<string, string> = {
  mama: 'bg-mama',
  mini: 'bg-mini',
  home: 'bg-surface-muted',
};

/**
 * Desktop category navigation (≥1024px). Radix NavigationMenu gives hover-intent opening, click and
 * keyboard support (Enter/Space/arrows), Esc to close and correct focus return.
 */
export function MegaMenu({ categories }: { categories: NavCategory[] }) {
  return (
    <NavigationMenu.Root
      delayDuration={150}
      className="relative hidden border-t border-line lg:block"
    >
      <NavigationMenu.List className="container-page flex items-center gap-1">
        {categories.map((category) => (
          <NavigationMenu.Item key={category.slug}>
            <NavigationMenu.Trigger
              className={cn(
                'group inline-flex h-12 items-center gap-1 rounded-full px-3 text-small font-semibold text-ink',
                'transition-colors hover:bg-mini hover:text-action data-[state=open]:bg-mini data-[state=open]:text-action',
              )}
            >
              {category.name}
              <ChevronDown
                aria-hidden
                className="size-4 text-ink-muted transition-transform duration-200 group-data-[state=open]:rotate-180"
              />
            </NavigationMenu.Trigger>
            <NavigationMenu.Content className="data-[motion^=from-]:animate-fade-in data-[motion^=to-]:animate-fade-out">
              <div className="container-page grid grid-cols-12 gap-8 py-8">
                <div className="col-span-9 grid grid-cols-3 gap-x-8 gap-y-6">
                  {category.children.map((child) => (
                    <div key={child.slug}>
                      <NavigationMenu.Link asChild>
                        <Link
                          href={child.href}
                          className="text-small font-semibold text-ink hover:text-accent"
                        >
                          {child.name}
                        </Link>
                      </NavigationMenu.Link>
                      {child.children.length > 0 ? (
                        <ul className="mt-2 space-y-1.5">
                          {child.children.map((leaf) => (
                            <li key={leaf.slug}>
                              <NavigationMenu.Link asChild>
                                <Link
                                  href={leaf.href}
                                  className="text-small text-ink-muted hover:text-ink hover:underline"
                                >
                                  {leaf.name}
                                </Link>
                              </NavigationMenu.Link>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  ))}
                </div>
                <div
                  className={cn(
                    'col-span-3 flex flex-col justify-between rounded-lg p-6',
                    audienceTint[category.audience ?? 'home'],
                  )}
                >
                  <div>
                    <p
                      className={cn(
                        'text-h3 font-semibold text-ink',
                        category.audience === 'mini' && 'font-kids',
                      )}
                    >
                      {category.name}
                    </p>
                    {category.audience === 'mini' ? (
                      <ul className="mt-4 flex flex-wrap gap-2" aria-label="Shop by age">
                        {AGE_LINKS.map((age) => (
                          <li key={age.group}>
                            <NavigationMenu.Link asChild>
                              <Link
                                href={age.href}
                                className="inline-flex rounded-full border border-line-strong bg-surface px-3 py-1.5 text-meta font-medium text-ink hover:border-ink"
                              >
                                {age.label}
                              </Link>
                            </NavigationMenu.Link>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                  <NavigationMenu.Link asChild>
                    <Link
                      href={category.href}
                      className="mt-6 text-small font-semibold text-link underline underline-offset-4"
                    >
                      Shop all {category.name}
                    </Link>
                  </NavigationMenu.Link>
                </div>
              </div>
            </NavigationMenu.Content>
          </NavigationMenu.Item>
        ))}
        <NavigationMenu.Item>
          <NavigationMenu.Trigger className="group ml-1 inline-flex h-9 items-center gap-1 rounded-full bg-brand-sun px-4 text-small font-bold text-ink transition-colors hover:bg-ink hover:text-inverse data-[state=open]:bg-ink data-[state=open]:text-inverse">
            Deals
            <ChevronDown
              aria-hidden
              className="size-4 transition-transform duration-200 group-data-[state=open]:rotate-180"
            />
          </NavigationMenu.Trigger>
          <NavigationMenu.Content>
            <ul className="container-page flex flex-wrap gap-3 py-8">
              {DEAL_LINKS.map((deal) => (
                <li key={deal.href}>
                  <NavigationMenu.Link asChild>
                    <Link
                      href={deal.href}
                      className="inline-flex rounded-full bg-deal px-5 py-2.5 text-small font-semibold text-ink hover:bg-brand-sun"
                    >
                      {deal.label}
                    </Link>
                  </NavigationMenu.Link>
                </li>
              ))}
            </ul>
          </NavigationMenu.Content>
        </NavigationMenu.Item>
        <NavigationMenu.Item className="ml-auto">
          <NavigationMenu.Link asChild>
            <Link
              href="/track"
              className="inline-flex h-12 items-center gap-2 px-3 text-small font-semibold text-ink hover:text-action"
            >
              <Truck aria-hidden className="size-4 text-brand" />
              Track your order
            </Link>
          </NavigationMenu.Link>
        </NavigationMenu.Item>
      </NavigationMenu.List>
      <div className="absolute inset-x-0 top-full z-50">
        <NavigationMenu.Viewport className="relative h-(--radix-navigation-menu-viewport-height) w-full overflow-hidden border-b border-line bg-surface shadow-e2 transition-[height] duration-200 ease-enter data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in" />
      </div>
    </NavigationMenu.Root>
  );
}
