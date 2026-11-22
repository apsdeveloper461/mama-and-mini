'use client';

import { IconButton } from '@mm/ui';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * A horizontal row that scrolls natively (swipe on phones, scroll-snap everywhere) with previous
 * and next buttons from tablet up. The buttons only appear when there is more to see.
 */
export function RowScroller({ label, children }: { label: string; children: ReactNode }) {
  const listRef = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  const measure = useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    const max = list.scrollWidth - list.clientWidth;
    setEdges({ start: list.scrollLeft <= 4, end: list.scrollLeft >= max - 4 });
  }, []);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    measure();
    list.addEventListener('scroll', measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => {
      list.removeEventListener('scroll', measure);
      observer.disconnect();
    };
  }, [measure]);

  const page = (direction: 1 | -1) => {
    const list = listRef.current;
    if (!list) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    list.scrollBy({
      left: direction * list.clientWidth * 0.9,
      behavior: reduce ? 'auto' : 'smooth',
    });
  };

  const scrollable = !(edges.start && edges.end);

  return (
    <div className="relative">
      <ul
        ref={listRef}
        aria-label={label}
        className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pt-1 pb-3 sm:mx-0 sm:scroll-px-0 sm:gap-4 sm:px-0"
      >
        {children}
      </ul>
      {scrollable ? (
        <div className="pointer-events-none absolute inset-y-0 -right-3 -left-3 hidden items-center justify-between sm:flex xl:-right-5 xl:-left-5">
          <IconButton
            label={`Previous ${label.toLowerCase()}`}
            variant="secondary"
            className="pointer-events-auto rounded-full shadow-e2 disabled:invisible"
            onClick={() => page(-1)}
            disabled={edges.start}
          >
            <ChevronLeft aria-hidden className="size-5" />
          </IconButton>
          <IconButton
            label={`Next ${label.toLowerCase()}`}
            variant="secondary"
            className="pointer-events-auto rounded-full shadow-e2 disabled:invisible"
            onClick={() => page(1)}
            disabled={edges.end}
          >
            <ChevronRight aria-hidden className="size-5" />
          </IconButton>
        </div>
      ) : null}
    </div>
  );
}
