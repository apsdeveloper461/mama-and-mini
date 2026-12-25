import Link from 'next/link';
import type { NavCategory } from '@/lib/site';

/**
 * A slow, endless line of the main departments in large italic type. Each name is a real link;
 * the line pauses under the pointer or keyboard focus, and becomes a still, swipeable row under
 * reduced motion. The second copy exists only to make the loop seamless and is hidden.
 */
export function CategoryMarquee({ categories }: { categories: NavCategory[] }) {
  if (categories.length === 0) return null;
  const items = (copy: number) =>
    categories.map((category) => (
      <li key={`${copy}-${category.slug}`} className="flex items-center">
        <Link
          href={category.href}
          tabIndex={copy === 0 ? undefined : -1}
          className="px-6 font-display text-[clamp(1.75rem,4vw,3.25rem)] text-ink italic transition-colors hover:text-brand focus-visible:text-brand lg:px-10"
        >
          {category.name}
        </Link>
        <span aria-hidden="true" className="text-xl text-brand-sun">
          ✦
        </span>
      </li>
    ));

  return (
    <nav aria-label="Departments" className="marquee border-y border-line bg-surface py-5 lg:py-7">
      <div className="marquee-track">
        <ul className="flex">{items(0)}</ul>
        <ul className="flex" aria-hidden="true">
          {items(1)}
        </ul>
      </div>
    </nav>
  );
}
