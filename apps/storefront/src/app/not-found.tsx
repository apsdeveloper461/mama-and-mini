import { Button } from '@mm/ui';
import { EmptyState } from '@mm/ui/server';
import { Search } from 'lucide-react';
import Link from 'next/link';
import { HeartDoodle } from '@/components/decor/doodles';
import { NAV_CATEGORIES } from '@/lib/site';

export const metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <div className="container-page py-12">
      <EmptyState
        illustration={<HeartDoodle className="size-14" />}
        title="We couldn't find that page"
        description="It may have moved, or the link might be mistyped. Try a search, or start from one of our categories."
        action={
          <form action="/search" role="search" className="flex w-full max-w-md gap-2">
            <label htmlFor="not-found-search" className="sr-only">
              Search products
            </label>
            <input
              id="not-found-search"
              name="q"
              type="search"
              placeholder="Search products"
              className="h-12 min-w-0 flex-1 rounded-full border border-line-input bg-surface px-5 text-body text-ink focus:border-ink focus:outline-none"
            />
            <Button type="submit" size="lg" leadingIcon={<Search />}>
              Search
            </Button>
          </form>
        }
      />
      <ul className="mx-auto flex max-w-2xl flex-wrap justify-center gap-2">
        {NAV_CATEGORIES.map((category) => (
          <li key={category.slug}>
            <Link
              href={category.href}
              className="inline-flex min-h-11 items-center rounded-full border border-line-strong bg-surface px-4 text-small font-medium text-ink hover:border-ink"
            >
              {category.name}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
