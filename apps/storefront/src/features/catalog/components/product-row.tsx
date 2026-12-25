import type { StoreProductCard } from '@mm/contracts';
import { cn } from '@mm/ui/server';
import type { ComponentProps, ReactNode } from 'react';
import { SectionHeading } from '@/features/home/section-heading';
import { ProductCard } from './product-card';
import { RowScroller } from './row-scroller';

/**
 * A titled row of product cards (docs/PLAN.md §5.4 Home 4 and 7): 2.2 cards visible on phones so
 * the peek invites a swipe, three on tablets, four from laptop up. Renders nothing when empty.
 */
export function ProductRow({
  id,
  title,
  kicker,
  description,
  tone,
  action,
  products,
  className,
}: {
  id: string;
  title: ReactNode;
  kicker?: string;
  description?: ReactNode;
  tone?: ComponentProps<typeof SectionHeading>['tone'];
  action?: { label: string; href: string };
  products: StoreProductCard[];
  className?: string;
}) {
  if (products.length === 0) return null;
  const label = typeof title === 'string' ? title : id;
  return (
    <section aria-labelledby={id} className={cn('container-wide py-12 lg:py-16', className)}>
      <SectionHeading
        id={id}
        title={title}
        kicker={kicker}
        description={description}
        tone={tone}
        action={action}
      />
      <div className="mt-8">
        <RowScroller label={label}>
          {products.map((card) => (
            <li
              key={card.id}
              className="w-[calc((100%-1.5rem)/2.2)] shrink-0 snap-start sm:w-[calc((100%-2rem)/3)] lg:w-[calc((100%-3rem)/4)]"
            >
              <ProductCard card={card} />
            </li>
          ))}
        </RowScroller>
      </div>
    </section>
  );
}
