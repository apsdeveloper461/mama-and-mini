'use client';

import { MessageCircle } from 'lucide-react';
import { usePathname } from 'next/navigation';

/** Pages with their own buy bar or full-width form actions, which the floating button would cover. */
const HIDDEN_ON = ['/p/', '/cart', '/checkout', '/order/', '/account'];

/**
 * Floating WhatsApp help button. Hidden where sticky buy/checkout bars live — those pages offer an
 * inline "Ask on WhatsApp" instead (docs/PLAN.md §5.4).
 */
export function WhatsAppFab({ href }: { href: string }) {
  const pathname = usePathname();
  if (HIDDEN_ON.some((prefix) => pathname.startsWith(prefix))) return null;

  return (
    <a
      href={href}
      target={href.startsWith('http') ? '_blank' : undefined}
      rel="noopener noreferrer"
      aria-label="Chat with us on WhatsApp"
      className="fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 inline-flex size-14 items-center justify-center rounded-full border border-line bg-surface text-success shadow-e3 transition-transform duration-150 hover:scale-105 active:scale-95"
    >
      <MessageCircle aria-hidden className="size-7" />
    </a>
  );
}
