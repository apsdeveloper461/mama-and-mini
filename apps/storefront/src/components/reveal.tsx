'use client';

import { cn } from '@mm/ui';
import { useEffect, useRef, type ReactNode } from 'react';

/**
 * Reveal-on-scroll wrapper (docs/PLAN.md §5.3): fade + 16px rise (or a clip-path wipe for banner
 * art), once, at 15% visibility. Content is visible without JS and under reduced motion.
 */
export function Reveal({
  children,
  className,
  variant = 'rise',
  delayMs,
  replay = false,
}: {
  children: ReactNode;
  className?: string;
  variant?: 'rise' | 'wipe';
  delayMs?: number;
  /** Reverses the small rise on scroll-out while keeping content visible. */
  replay?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (!('IntersectionObserver' in window)) {
      element.classList.add('is-visible');
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const inView = entries.some((entry) => entry.isIntersecting);
        if (inView) {
          element.classList.add('is-visible');
          if (!replay) observer.disconnect();
        } else if (replay) {
          element.classList.remove('is-visible');
        }
      },
      { threshold: 0.15 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [replay]);

  return (
    <div
      ref={ref}
      className={cn(
        'reveal',
        variant === 'wipe' && 'reveal-wipe',
        replay && 'reveal-replay',
        className,
      )}
      style={delayMs ? { transitionDelay: `${delayMs}ms` } : undefined}
    >
      {children}
    </div>
  );
}
