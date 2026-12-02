import { MessageCircle } from 'lucide-react';
import Link from 'next/link';
import { DupattaCurve } from '@/components/decor/doodles';
import { ABOUT_LINKS, HELP_LINKS, NAV_CATEGORIES, site } from '@/lib/site';

function FooterColumn({
  title,
  links,
}: {
  title: string;
  links: ReadonlyArray<{ label: string; href: string }>;
}) {
  return (
    <div>
      <h2 className="text-small font-semibold tracking-wide text-inverse uppercase">{title}</h2>
      <ul className="mt-3 space-y-1">
        {links.map((link) => (
          <li key={link.href}>
            <Link
              href={link.href}
              className="inline-flex min-h-10 items-center text-small text-inverse/80 hover:text-inverse hover:underline"
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Plum footer with a WhatsApp help entry point and the tagline (docs/PLAN.md §5.4 item 9). */
export function SiteFooter({ whatsappHref }: { whatsappHref: string | null }) {
  const shopLinks = NAV_CATEGORIES.map((category) => ({
    label: category.name,
    href: category.href,
  }));
  return (
    <footer className="mt-16 text-inverse">
      <DupattaCurve className="-mb-px block h-8 w-full text-brand-deep md:h-12" />
      <div className="bg-brand-deep">
        <div className="container-page grid gap-10 py-12 md:grid-cols-2 lg:grid-cols-12 lg:py-16">
          <div className="lg:col-span-4">
            <p className="font-display font-extrabold text-h2 text-inverse">
              Mama <span className="text-brand-sun">&amp;</span> Mini
            </p>
            <p className="mt-1 text-small tracking-[0.18em] text-inverse/80 uppercase">
              {site.tagline}
            </p>
            <p className="mt-4 max-w-sm text-small text-inverse/80">
              Every product is hand-picked for quality and value — for mama, for mini and for home.
            </p>
            {whatsappHref ? (
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-6 inline-flex min-h-12 items-center gap-2 rounded-full bg-inverse px-5 text-small font-semibold text-ink hover:bg-mini"
              >
                <MessageCircle aria-hidden className="size-5 text-success" />
                Chat with us on WhatsApp
              </a>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-8">
            <FooterColumn title="Shop" links={shopLinks} />
            <FooterColumn title="Help" links={HELP_LINKS} />
            <FooterColumn title="About" links={ABOUT_LINKS} />
          </div>
        </div>
        <div className="border-t border-inverse/15">
          <div className="container-page flex flex-col gap-2 py-6 text-meta text-inverse/80 sm:flex-row sm:items-center sm:justify-between">
            <p>
              © {new Date().getFullYear()} {site.name}. {site.descriptor}.
            </p>
            <p>Delivering in Pakistan · Prices in PKR</p>
          </div>
        </div>
      </div>
    </footer>
  );
}
