'use client';

import { cn } from '@mm/ui';
import { useEffect, useRef, type ReactNode } from 'react';

/**
 * Adds a small, reversible movement to decorative scenes as they enter and leave the viewport.
 * The content stays visible without JavaScript and the observer never changes document layout.
 */
export function ScrollScene({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (!('IntersectionObserver' in window)) {
      element.classList.add('is-in-view');
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry) element.classList.toggle('is-in-view', entry.isIntersecting);
      },
      { threshold: 0.08, rootMargin: '0px 0px -8% 0px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className={cn('scroll-scene', className)}>
      {children}
    </div>
  );
}
