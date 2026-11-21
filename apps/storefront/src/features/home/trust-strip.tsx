import Link from 'next/link';
import type { TrustClaim } from '@/lib/trust';

/** Homepage trust strip on a mint band (docs/PLAN.md §5.4 Home 2). Renders nothing until claims are confirmed. */
export function TrustStrip({ claims }: { claims: TrustClaim[] }) {
  if (claims.length === 0) return null;
  return (
    <section aria-label="Why shop with Mama & Mini" className="bg-mini">
      <ul className="container-wide grid grid-cols-2 gap-x-4 gap-y-6 py-8 sm:grid-cols-3 lg:grid-cols-6 lg:py-10">
        {claims.map(({ key, title, detail, href, icon: Icon }) => (
          <li key={key}>
            <Link href={href} className="group flex items-start gap-3 rounded-lg p-1">
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-surface text-success shadow-e1">
                <Icon aria-hidden className="size-5" />
              </span>
              <span className="flex flex-col">
                <span className="text-small font-semibold text-ink group-hover:underline">
                  {title}
                </span>
                <span className="text-meta text-ink-muted">{detail}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
