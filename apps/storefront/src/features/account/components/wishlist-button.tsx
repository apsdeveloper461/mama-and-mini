'use client';

import { Button, notify } from '@mm/ui';
import { Heart } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { setWishlisted, wishlistState } from '../server/account-actions';

/**
 * "Save to wishlist" on the product page. The page itself is cached for everyone, so whether this
 * visitor has it saved is asked for after it loads.
 */
export function WishlistButton({ productId, title }: { productId: string; title: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [state, setState] = useState<{ signedIn: boolean; saved: boolean } | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let current = true;
    void wishlistState(productId)
      .catch(() => ({ signedIn: false, saved: false }))
      .then((next) => {
        if (current) setState(next);
      });
    return () => {
      current = false;
    };
  }, [productId]);

  if (state && !state.signedIn) {
    return (
      <Link
        href={`/account/login?next=${encodeURIComponent(pathname)}`}
        className="inline-flex min-h-11 items-center gap-2 text-small font-medium text-ink underline-offset-4 hover:underline"
      >
        <Heart aria-hidden className="size-5" /> Sign in to save to your wishlist
      </Link>
    );
  }

  const saved = state?.saved ?? false;
  const toggle = () =>
    startTransition(async () => {
      const result = await setWishlisted(productId, !saved);
      if (result.ok) {
        setState({ signedIn: true, saved: !saved });
        notify.success(saved ? 'Removed from your wishlist' : 'Saved to your wishlist', {
          action: saved
            ? undefined
            : { label: 'View', onClick: () => router.push('/account/wishlist') },
        });
      } else if (result.signedOut) {
        setState({ signedIn: false, saved: false });
      } else {
        notify.error(result.error ?? 'Could not update your wishlist. Try again.');
      }
    });

  return (
    <Button
      variant="ghost"
      size="sm"
      className="self-start"
      onClick={toggle}
      disabled={!state || pending}
      aria-pressed={saved}
      aria-label={saved ? `Remove ${title} from your wishlist` : `Save ${title} to your wishlist`}
      leadingIcon={<Heart aria-hidden className={saved ? 'fill-action text-action' : undefined} />}
    >
      {saved ? 'Saved to wishlist' : 'Save to wishlist'}
    </Button>
  );
}

/** Under each card on the wishlist page. */
export function RemoveFromWishlist({ productId, title }: { productId: string; title: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      aria-label={`Remove ${title} from your wishlist`}
      onClick={() =>
        startTransition(async () => {
          const result = await setWishlisted(productId, false);
          if (result.ok) {
            notify.success('Removed from your wishlist');
            router.refresh();
          } else {
            notify.error(result.error ?? 'Could not update your wishlist. Try again.');
          }
        })
      }
    >
      Remove
    </Button>
  );
}
