'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { TRUST_CLAIMS, type TrustClaimKey } from '@/lib/trust';

/**
 * Compact one-line trust bar under the header on every page except Home, which shows the full trust
 * strip after the hero instead (docs/PLAN.md C7). Hidden on checkout, which has its own trust panel.
 */
export function TrustBar({
  claims,
}: {
  claims: Array<{ key: TrustClaimKey; title: string; href: string }>;
}) {
  const pathname = usePathname();
  if (claims.length === 0 || pathname === '/' || pathname.startsWith('/checkout')) return null;

  return (
    <div className="border-b border-line bg-mini">
      <ul className="container-page no-scrollbar flex h-9 items-center gap-6 overflow-x-auto text-meta whitespace-nowrap text-ink">
        {claims.map((claim) => {
          const Icon = TRUST_CLAIMS.find((c) => c.key === claim.key)?.icon;
          return (
            <li key={claim.key}>
              <Link href={claim.href} className="inline-flex items-center gap-1.5 hover:underline">
                {Icon ? <Icon aria-hidden className="size-4 text-success" /> : null}
                {claim.title}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
