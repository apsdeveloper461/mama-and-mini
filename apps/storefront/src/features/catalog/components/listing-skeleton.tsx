import { Skeleton } from '@mm/ui/server';

/** Matches the listing layout so nothing jumps when results arrive (docs/PLAN.md §5.7). */
export function ListingSkeleton() {
  return (
    <div className="container-wide pt-4 pb-16 lg:pt-6" aria-busy="true">
      <span className="sr-only" role="status">
        Loading products…
      </span>
      <Skeleton className="h-4 w-48" />
      <Skeleton className="mt-6 h-10 w-72 max-w-full" />
      <Skeleton className="mt-3 h-5 w-96 max-w-full" />
      <div className="mt-8 lg:grid lg:grid-cols-[264px_minmax(0,1fr)] lg:gap-10">
        <div className="hidden flex-col gap-4 lg:flex">
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className="h-6 w-full" />
          ))}
        </div>
        <div>
          <Skeleton className="h-11 w-full" />
          <ul className="mt-5 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }, (_, index) => (
              <li key={index} className="flex flex-col gap-3">
                <Skeleton className="aspect-square w-full rounded-lg" />
                <Skeleton className="h-4 w-4/5" />
                <Skeleton className="h-5 w-1/3" />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
