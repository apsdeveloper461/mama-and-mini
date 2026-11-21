import type { Metadata } from 'next';
import type { ReactNode } from 'react';

/** Account pages are personal: never indexed (docs/PLAN.md §4.1). */
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AccountLayout({ children }: { children: ReactNode }) {
  return children;
}
