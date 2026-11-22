import type { MyWishlist } from '@mm/contracts';
import { EmptyState, buttonVariants } from '@mm/ui/server';
import Link from 'next/link';
import { HeartDoodle } from '@/components/decor/doodles';
import { AccountShell } from '@/features/account/components/account-shell';
import { RemoveFromWishlist } from '@/features/account/components/wishlist-button';
import { ProductCard } from '@/features/catalog/components/product-card';
import { storeApiOrSignIn } from '@/lib/api/server';

export const metadata = { title: 'Your wishlist', robots: { index: false, follow: false } };

export default async function WishlistPage() {
  const list = await storeApiOrSignIn<MyWishlist>('/v1/me/wishlist');
  return (
    <AccountShell
      active="/account/wishlist"
      title="Your wishlist"
      description="Things you love, saved for later. Prices shown are today's."
    >
      {list.data.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface">
          <EmptyState
            illustration={<HeartDoodle className="size-12" />}
            title="Nothing saved yet"
            description="Tap “Save to wishlist” on any product to keep it here."
            action={
              <Link href="/collections/new-arrivals" className={buttonVariants({ size: 'lg' })}>
                See new arrivals
              </Link>
            }
          />
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
          {list.data.map((card) => (
            <li key={card.id} className="flex flex-col gap-1">
              <ProductCard
                card={card}
                sizes="(min-width: 1280px) 20vw, (min-width: 768px) 28vw, 45vw"
              />
              <RemoveFromWishlist productId={card.id} title={card.title} />
            </li>
          ))}
        </ul>
      )}
    </AccountShell>
  );
}
