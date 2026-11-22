import type { MyOrderList } from '@mm/contracts';
import { EmptyState, Pagination, buttonVariants } from '@mm/ui/server';
import Link from 'next/link';
import { HeartDoodle } from '@/components/decor/doodles';
import { AccountShell } from '@/features/account/components/account-shell';
import { OrderCards } from '@/features/account/components/order-cards';
import { storeApiOrSignIn } from '@/lib/api/server';

export const metadata = { title: 'Your orders', robots: { index: false, follow: false } };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function OrdersPage({ searchParams }: Props) {
  const { page } = await searchParams;
  const current = typeof page === 'string' && /^\d{1,4}$/.test(page) ? page : '1';
  const list = await storeApiOrSignIn<MyOrderList>(`/v1/me/orders?page=${current}`);

  return (
    <AccountShell
      active="/account/orders"
      title="Your orders"
      description="Orders placed while signed in. For an order placed as a guest, use Track your order."
    >
      {list.data.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface">
          <EmptyState
            illustration={<HeartDoodle className="size-12" />}
            title="No orders yet"
            description="When you place an order, you can follow every step of its journey here."
            action={
              <div className="flex flex-wrap justify-center gap-3">
                <Link href="/" className={buttonVariants({ size: 'lg' })}>
                  Start shopping
                </Link>
                <Link
                  href="/track"
                  className={buttonVariants({ size: 'lg', variant: 'secondary' })}
                >
                  Track a guest order
                </Link>
              </div>
            }
          />
        </div>
      ) : (
        <>
          <OrderCards orders={list.data} />
          <div className="mt-6">
            <Pagination
              page={list.meta.page}
              totalPages={list.meta.totalPages}
              getHref={(n) => `/account/orders?page=${n}`}
              linkComponent={Link}
            />
          </div>
        </>
      )}
    </AccountShell>
  );
}
