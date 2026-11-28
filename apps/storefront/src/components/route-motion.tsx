'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef, type ReactNode } from 'react';

/** A short, post-navigation entrance; the initial paint is never hidden behind animation. */
export function RouteMotion({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const previousPath = useRef(pathname);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    const element = ref.current;
    if (!element) return;

    element.classList.add('route-motion-enter');
    const timer = window.setTimeout(() => element.classList.remove('route-motion-enter'), 320);
    return () => {
      window.clearTimeout(timer);
      element.classList.remove('route-motion-enter');
    };
  }, [pathname]);

  return <div ref={ref}>{children}</div>;
}
