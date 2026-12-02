import { Breadcrumb } from '@mm/ui/server';
import { MessageCircle } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { breadcrumbData, JsonLd } from '@/lib/seo';
import { whatsappHref } from '@/lib/site';

export type ContentSection = { id: string; title: string; body: ReactNode };

type Props = {
  path: string;
  title: string;
  kicker?: string;
  intro: ReactNode;
  /** Shown under the intro, e.g. "Last updated …" on legal pages. */
  meta?: string;
  /** With three or more sections an "On this page" list helps long policies. */
  sections?: ContentSection[];
  children?: ReactNode;
  /** The help box at the end; off on pages that are already about contacting us. */
  showHelp?: boolean;
};

/** Shared layout for the help and policy pages (docs/PLAN.md §4.1 "Content & policy"). */
export function ContentPage({
  path,
  title,
  kicker,
  intro,
  meta,
  sections = [],
  children,
  showHelp = true,
}: Props) {
  const help = whatsappHref('Hi Mama & Mini, I have a question.');
  return (
    <div className="container-page pt-6 pb-16">
      <JsonLd
        data={breadcrumbData([
          { name: 'Home', path: '/' },
          { name: title, path },
        ])}
      />
      <Breadcrumb linkComponent={Link} items={[{ label: 'Home', href: '/' }, { label: title }]} />
      <header className="mt-4 max-w-3xl">
        {kicker ? (
          <p className="text-small font-semibold tracking-wide text-link uppercase">{kicker}</p>
        ) : null}
        <h1 className="mt-1 font-display text-h1 font-extrabold text-ink">{title}</h1>
        <div className="mt-3 text-body text-ink-muted lg:text-[1.0625rem]">{intro}</div>
        {meta ? <p className="mt-3 text-meta text-ink-muted">{meta}</p> : null}
      </header>

      <div className="mt-10 grid gap-10 lg:grid-cols-12">
        {sections.length >= 3 ? (
          <nav aria-label="On this page" className="lg:col-span-3">
            <div className="rounded-lg border border-line bg-surface p-4 lg:sticky lg:top-28">
              <h2 className="text-small font-semibold text-ink">On this page</h2>
              <ul className="mt-2 space-y-1">
                {sections.map((section) => (
                  <li key={section.id}>
                    <a
                      href={`#${section.id}`}
                      className="inline-flex min-h-10 items-center text-small text-ink-muted hover:text-ink hover:underline"
                    >
                      {section.title}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </nav>
        ) : null}

        <div className={sections.length >= 3 ? 'lg:col-span-9' : 'lg:col-span-9 lg:col-start-1'}>
          <div className="max-w-3xl space-y-10">
            {children}
            {sections.map((section) => (
              <section key={section.id} id={section.id} className="scroll-mt-28">
                <h2 className="font-display text-h3 font-extrabold text-ink">{section.title}</h2>
                <div className="prose-content mt-3">{section.body}</div>
              </section>
            ))}
          </div>

          {showHelp ? (
            <aside className="mt-12 flex max-w-3xl flex-col gap-4 rounded-lg bg-mini p-6 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-h3 font-extrabold text-ink">
                  Still have a question?
                </h2>
                <p className="mt-1 text-small text-ink-muted">
                  Real people reply, usually within a few hours.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {help ? (
                  <a
                    href={help}
                    target={help.startsWith('http') ? '_blank' : undefined}
                    rel={help.startsWith('http') ? 'noopener noreferrer' : undefined}
                    className="inline-flex min-h-12 items-center gap-2 rounded-full bg-ink px-5 text-small font-semibold text-inverse hover:bg-ink/90"
                  >
                    <MessageCircle aria-hidden className="size-5" />
                    WhatsApp us
                  </a>
                ) : null}
                <Link
                  href="/contact"
                  className="inline-flex min-h-12 items-center rounded-full border border-line-strong bg-surface px-5 text-small font-semibold text-ink hover:border-ink"
                >
                  Contact us
                </Link>
              </div>
            </aside>
          ) : null}
        </div>
      </div>
    </div>
  );
}
