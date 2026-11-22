'use client';

import { cn } from '@mm/ui';
import { useRouter } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useTransition,
  type ReactNode,
} from 'react';

type ListingNavigation = { pending: boolean; go: (href: string) => void };

const ListingContext = createContext<ListingNavigation | null>(null);

/**
 * Filter and sort changes are navigations (state lives in the URL). This keeps the page in place
 * while the new results load and lets the results area show that something is happening.
 */
export function ListingShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const go = useCallback(
    (href: string) => startTransition(() => router.push(href, { scroll: false })),
    [router],
  );
  const value = useMemo(() => ({ pending, go }), [pending, go]);
  return <ListingContext.Provider value={value}>{children}</ListingContext.Provider>;
}

export function useListingNavigation(): ListingNavigation {
  const context = useContext(ListingContext);
  if (!context) throw new Error('useListingNavigation must be used inside <ListingShell>');
  return context;
}

/** The results region: dims and reports busy while new results load. */
export function ListingResults({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const { pending } = useListingNavigation();
  return (
    <div
      aria-busy={pending}
      className={cn(
        'transition-opacity duration-200 motion-reduce:transition-none',
        pending && 'opacity-60',
        className,
      )}
    >
      {children}
    </div>
  );
}
