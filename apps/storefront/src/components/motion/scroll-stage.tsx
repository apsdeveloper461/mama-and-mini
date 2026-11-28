'use client';

import { cn } from '@mm/ui';
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';

/**
 * A tall section with a sticky inside: as the shopper scrolls through it, `--p` goes from 0 to 1
 * on the element and plain CSS turns that into movement (see globals.css "Scroll stages").
 *
 * This is the only scroll code on the site. It writes one number per frame and never changes
 * layout. With reduced motion it does nothing: `--p` stays 0 and the CSS shows a still version.
 */
export function ScrollStage({
  children,
  className,
  style,
  as: Tag = 'section',
  ...rest
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  as?: 'section' | 'div';
  'aria-labelledby'?: string;
  id?: string;
}) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let frame = 0;
    const update = () => {
      frame = 0;
      // Pinned parts sit just below the sticky site header, whatever its height on this screen.
      const header = document.querySelector('header');
      if (header) element.style.setProperty('--hh', `${header.offsetHeight}px`);
      const rect = element.getBoundingClientRect();
      const travel = rect.height - window.innerHeight;
      // Sections shorter than the screen still move a little as they pass through it.
      const progress =
        travel > 0
          ? -rect.top / travel
          : (window.innerHeight - rect.top) / (window.innerHeight + rect.height);
      const p = Math.min(1, Math.max(0, progress));
      element.style.setProperty('--p', p.toFixed(4));
      // Lets CSS hide controls that have faded out, so they can't be clicked or tabbed to.
      element.toggleAttribute('data-scrolled', p > 0.35);
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };

    element.classList.add('is-staged');
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (frame) window.cancelAnimationFrame(frame);
      element.classList.remove('is-staged');
    };
  }, []);

  return (
    <Tag
      ref={ref as never}
      className={cn('scroll-stage', className)}
      style={{ '--p': 0, ...style } as CSSProperties}
      {...rest}
    >
      {children}
    </Tag>
  );
}
