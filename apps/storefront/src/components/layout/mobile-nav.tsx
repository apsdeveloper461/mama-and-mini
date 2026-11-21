'use client';

import { Accordion, AccordionItem, IconButton, Sheet, SheetContent, SheetTrigger } from '@mm/ui';
import { Menu, MessageCircle, Search } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { AGE_LINKS, DEAL_LINKS, HELP_LINKS, type NavCategory } from '@/lib/site';

/** Mobile/tablet navigation drawer (<1024px): search, categories, shop by age, deals and help. */
export function MobileNav({
  categories,
  whatsappHref,
}: {
  categories: NavCategory[];
  whatsappHref: string | null;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <IconButton label="Open menu" className="lg:hidden">
          <Menu />
        </IconButton>
      </SheetTrigger>
      <SheetContent side="left" title="Menu" className="bg-canvas">
        <form action="/search" role="search" className="relative mb-4" onSubmit={close}>
          <label htmlFor="mobile-search" className="sr-only">
            Search products
          </label>
          <input
            id="mobile-search"
            name="q"
            type="search"
            placeholder="Search toys, baby care, gifts…"
            className="h-12 w-full rounded-full border border-line-input bg-surface pr-4 pl-11 text-body text-ink placeholder:text-ink-subtle focus:border-ink focus:outline-none"
          />
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-ink-muted"
          />
        </form>

        <Accordion type="single" collapsible>
          {categories.map((category) => (
            <AccordionItem key={category.slug} value={category.slug} title={category.name}>
              <ul className="space-y-1">
                <li>
                  <Link
                    href={category.href}
                    onClick={close}
                    className="flex min-h-11 items-center font-semibold text-link"
                  >
                    Shop all {category.name}
                  </Link>
                </li>
                {category.children.map((child) => (
                  <li key={child.slug}>
                    <Link
                      href={child.href}
                      onClick={close}
                      className="flex min-h-11 items-center text-ink"
                    >
                      {child.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </AccordionItem>
          ))}
        </Accordion>

        <section aria-labelledby="mobile-age-heading" className="mt-6">
          <h2 id="mobile-age-heading" className="font-kids text-h3 font-semibold text-ink">
            Shop by age
          </h2>
          <ul className="mt-3 grid grid-cols-2 gap-2">
            {AGE_LINKS.map((age) => (
              <li key={age.group}>
                <Link
                  href={age.href}
                  onClick={close}
                  className="flex min-h-14 flex-col justify-center rounded-lg bg-mini px-3 py-2 text-ink"
                >
                  <span className="text-small font-semibold">{age.label}</span>
                  <span className="text-meta text-ink-muted">{age.range}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="mobile-deals-heading" className="mt-6">
          <h2 id="mobile-deals-heading" className="text-h3 font-semibold text-ink">
            Deals
          </h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {DEAL_LINKS.map((deal) => (
              <li key={deal.href}>
                <Link
                  href={deal.href}
                  onClick={close}
                  className="inline-flex min-h-11 items-center rounded-full bg-deal px-4 text-small font-semibold text-ink"
                >
                  {deal.label}
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <ul className="mt-6 border-t border-line pt-4">
          {HELP_LINKS.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                onClick={close}
                className="flex min-h-11 items-center text-ink-muted hover:text-ink"
              >
                {link.label}
              </Link>
            </li>
          ))}
          {whatsappHref ? (
            <li>
              <a
                href={whatsappHref}
                className="flex min-h-11 items-center gap-2 font-semibold text-ink"
                target="_blank"
                rel="noopener noreferrer"
              >
                <MessageCircle aria-hidden className="size-5 text-success" />
                Chat with us on WhatsApp
              </a>
            </li>
          ) : null}
        </ul>
      </SheetContent>
    </Sheet>
  );
}
