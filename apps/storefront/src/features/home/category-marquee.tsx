import Link from 'next/link';
import type { NavCategory } from '@/lib/site';

/** A user-controlled department rail, with full links that remain easy to swipe on small screens. */
export function CategoryMarquee({ categories }: { categories: NavCategory[] }) {
  if (categories.length === 0) return null;

  return (
    <nav aria-label="Departments" className="department-rail-wrap border-y border-line bg-surface">
      <ul className="department-rail container-wide no-scrollbar">
        {categories.map((category) => (
          <li key={category.slug} className="shrink-0">
            <Link href={category.href} className="department-rail-link">
              {category.name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
