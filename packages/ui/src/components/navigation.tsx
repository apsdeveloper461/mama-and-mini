import { ChevronDown } from 'lucide-react';
import { Accordion as AccordionPrimitive, Tabs as TabsPrimitive } from 'radix-ui';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '../lib/cn';
export { paginationRange } from './pagination-range';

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

// Breadcrumb and Pagination are hook-free and also exported from the server entry.
export * from './link-navigation';
