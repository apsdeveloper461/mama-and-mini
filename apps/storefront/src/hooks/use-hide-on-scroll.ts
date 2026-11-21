'use client';

import { useEffect, useState } from 'react';

/**
 * Hides the header while scrolling down past `threshold` and shows it again on any upward scroll
 * (docs/PLAN.md §5.4). Small jitters are ignored so the header doesn't flicker.
 */
export function useHideOnScroll(threshold = 120, tolerance = 8): boolean {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let last = window.scrollY;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const current = window.scrollY;
        const delta = current - last;
        if (current < threshold) setHidden(false);
        else if (delta > tolerance) setHidden(true);
        else if (delta < -tolerance) setHidden(false);
        if (Math.abs(delta) > tolerance) last = current;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
    };
  }, [threshold, tolerance]);

  return hidden;
}
