import Link from 'next/link';
import type { ReactNode } from 'react';

export function AuthFooterLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center font-medium text-link underline underline-offset-4 hover:text-ink"
    >
      {children}
    </Link>
  );
}

/** Centered 440px card for sign-in, registration and password pages (docs/PLAN.md §5.4). */
export function AuthCard({
  title,
  intro,
  children,
  footer,
}: {
  title: string;
  intro?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="bg-mama/60 px-4 py-10 md:py-16">
      <div className="mx-auto w-full max-w-[440px] rounded-xl border border-line bg-surface p-6 shadow-e1 md:p-8">
        <h1 className="font-display text-h2 font-extrabold text-ink">{title}</h1>
        {intro ? <div className="mt-2 text-small text-ink-muted">{intro}</div> : null}
        <div className="mt-6">{children}</div>
      </div>
      {footer ? (
        <div className="mx-auto mt-5 max-w-[440px] text-center text-small text-ink-muted">
          {footer}
        </div>
      ) : null}
    </div>
  );
}
