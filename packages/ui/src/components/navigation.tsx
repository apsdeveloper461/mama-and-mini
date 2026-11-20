import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { Accordion as AccordionPrimitive, Tabs as TabsPrimitive } from 'radix-ui';
import type { ComponentProps, ComponentType, ReactNode } from 'react';
import { cn } from '../lib/cn';

export const Tabs = TabsPrimitive.Root;

export function TabsList({ className, ...props }: ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn(
        'flex gap-1 overflow-x-auto border-b border-line [scrollbar-width:none]',
        className,
      )}
      {...props}
    />
  );
}

export function TabsTrigger({ className, ...props }: ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        '-mb-px inline-flex min-h-11 items-center gap-2 border-b-2 border-transparent px-4 text-small font-medium whitespace-nowrap text-ink-muted',
        'transition-colors hover:text-ink data-[state=active]:border-action data-[state=active]:text-ink',
        className,
      )}
      {...props}
    />
  );
}

export const TabsContent = TabsPrimitive.Content;

export const Accordion = AccordionPrimitive.Root;

export type AccordionItemProps = ComponentProps<typeof AccordionPrimitive.Item> & {
  title: ReactNode;
};

export function AccordionItem({ title, children, className, ...props }: AccordionItemProps) {
  return (
    <AccordionPrimitive.Item className={cn('border-b border-line', className)} {...props}>
      <AccordionPrimitive.Header>
        <AccordionPrimitive.Trigger className="group flex min-h-13 w-full items-center justify-between gap-4 py-3 text-left text-body font-semibold text-ink">
          {title}
          <ChevronDown
            aria-hidden
            className="size-5 shrink-0 text-ink-muted transition-transform duration-200 group-data-[state=open]:rotate-180"
          />
        </AccordionPrimitive.Trigger>
      </AccordionPrimitive.Header>
      <AccordionPrimitive.Content className="pb-4 text-body text-ink-muted">
        {children}
      </AccordionPrimitive.Content>
    </AccordionPrimitive.Item>
  );
}

type LinkLikeProps = {
  href: string;
  className?: string;
  children: ReactNode;
  'aria-current'?: 'page';
  'aria-label'?: string;
  rel?: string;
};
export type LinkComponent = ComponentType<LinkLikeProps>;

function DefaultLink(props: LinkLikeProps) {
  return <a {...props} />;
}

export type BreadcrumbItem = { label: string; href?: string };

export function Breadcrumb({
  items,
  linkComponent: Link = DefaultLink,
  className,
}: {
  items: BreadcrumbItem[];
  linkComponent?: LinkComponent;
  className?: string;
}) {
  return (
    <nav aria-label="Breadcrumb" className={cn('text-meta text-ink-muted', className)}>
      <ol className="flex flex-wrap items-center gap-1">
        {items.map((item, index) => {
          const last = index === items.length - 1;
          return (
            <li key={`${item.label}-${index}`} className="flex items-center gap-1">
              {item.href && !last ? (
                <Link
                  href={item.href}
                  className="underline-offset-2 hover:text-ink hover:underline"
                >
                  {item.label}
                </Link>
              ) : (
                <span aria-current={last ? 'page' : undefined} className={cn(last && 'text-ink')}>
                  {item.label}
                </span>
              )}
              {!last ? <ChevronRight aria-hidden className="size-3.5" /> : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** Page numbers to show: always first/last, current ±1, with ellipses. */
export function paginationRange(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set([1, total, current - 1, current, current + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const result: Array<number | 'ellipsis'> = [];
  sorted.forEach((page, index) => {
    const previous = sorted[index - 1];
    if (previous !== undefined && page - previous > 1) result.push('ellipsis');
    result.push(page);
  });
  return result;
}

export type PaginationProps = {
  page: number;
  totalPages: number;
  getHref: (page: number) => string;
  linkComponent?: LinkComponent;
  className?: string;
};

const pageLink =
  'inline-flex min-h-11 min-w-11 items-center justify-center rounded-full px-3 text-small font-medium text-ink hover:bg-surface-muted';

export function Pagination({
  page,
  totalPages,
  getHref,
  linkComponent: Link = DefaultLink,
  className,
}: PaginationProps) {
  if (totalPages <= 1) return null;
  return (
    <nav aria-label="Pagination" className={cn('flex items-center justify-center', className)}>
      <ul className="flex flex-wrap items-center gap-1">
        <li>
          {page > 1 ? (
            <Link
              href={getHref(page - 1)}
              className={pageLink}
              rel="prev"
              aria-label="Previous page"
            >
              <ChevronLeft aria-hidden className="size-5" />
            </Link>
          ) : null}
        </li>
        {paginationRange(page, totalPages).map((item, index) =>
          item === 'ellipsis' ? (
            <li key={`e-${index}`} aria-hidden className="px-2 text-ink-muted">
              …
            </li>
          ) : (
            <li key={item}>
              {item === page ? (
                <span
                  aria-current="page"
                  className={cn(pageLink, 'bg-ink text-inverse hover:bg-ink')}
                >
                  {item}
                </span>
              ) : (
                <Link href={getHref(item)} className={pageLink} aria-label={`Page ${item}`}>
                  {item}
                </Link>
              )}
            </li>
          ),
        )}
        <li>
          {page < totalPages ? (
            <Link href={getHref(page + 1)} className={pageLink} rel="next" aria-label="Next page">
              <ChevronRight aria-hidden className="size-5" />
            </Link>
          ) : null}
        </li>
      </ul>
    </nav>
  );
}
