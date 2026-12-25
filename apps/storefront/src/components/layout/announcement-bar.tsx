'use client';

import { IconButton } from '@mm/ui';
import { ArrowRight, X } from 'lucide-react';
import Link from 'next/link';
import { useState, useSyncExternalStore } from 'react';

const STORAGE_KEY = 'mm-announcement-dismissed';

/** Which announcement this device closed (storage can be blocked: then none). */
function readDismissed(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('storage', onChange);
  return () => window.removeEventListener('storage', onChange);
}

/**
 * Admin-managed line above the header (docs/PLAN.md §4.1). Closing it hides this announcement on
 * this device; a new message shows again. The inline script hides an already-closed bar before
 * first paint so it never flashes.
 */
export function AnnouncementBar({ text, href }: { text: string; href: string | null }) {
  const key = `${text}|${href ?? ''}`;
  const stored = useSyncExternalStore(subscribe, readDismissed, () => null);
  const [closedHere, setClosedHere] = useState<string | null>(null);
  const dismissed = closedHere === key || stored === key;

  const dismiss = () => {
    setClosedHere(key);
    try {
      window.localStorage.setItem(STORAGE_KEY, key);
    } catch {
      // Hidden for this visit only.
    }
  };

  return (
    <>
      <div
        key={key}
        id="announcement-bar"
        role="region"
        aria-label="Announcement"
        hidden={dismissed}
        data-key={key}
        suppressHydrationWarning
        className="bg-brand-deep text-inverse"
      >
        <div className="container-page flex min-h-11 items-center gap-2">
          <p className="flex-1 text-center text-meta sm:text-small">
            {href ? (
              <Link
                href={href}
                className="inline-flex items-center gap-1.5 underline-offset-4 hover:underline focus-visible:underline"
              >
                {text}
                <ArrowRight aria-hidden className="size-4 shrink-0" />
              </Link>
            ) : (
              text
            )}
          </p>
          <IconButton
            label="Close announcement"
            onClick={dismiss}
            className="-mr-2 shrink-0 text-inverse hover:bg-inverse/10"
          >
            <X aria-hidden className="size-4" />
          </IconButton>
        </div>
      </div>
      <script
        dangerouslySetInnerHTML={{
          // Only a constant here: the message itself is read from the element's data attribute.
          __html: `try{var b=document.getElementById('announcement-bar');if(b&&localStorage.getItem('${STORAGE_KEY}')===b.dataset.key)b.hidden=true}catch(e){}`,
        }}
      />
    </>
  );
}
