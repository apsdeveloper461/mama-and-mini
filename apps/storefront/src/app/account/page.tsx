import type { CustomerMe, MyOrderList } from '@mm/contracts';
import { Alert, Button } from '@mm/ui';
import { EmptyState, buttonVariants } from '@mm/ui/server';
import { formatPhonePK } from '@mm/utils';
import { LogOut } from 'lucide-react';
import Link from 'next/link';
import { HeartDoodle } from '@/components/decor/doodles';
import { AccountShell } from '@/features/account/components/account-shell';
import { OrderCards } from '@/features/account/components/order-cards';
import { ConfirmEmailReminder } from '@/features/account/components/resend-verification';
import { param, type SearchParams } from '@/features/account/search-params';
import { signOut } from '@/features/account/server/actions';
import { storeApiOrSignIn } from '@/lib/api/server';

export const metadata = { title: 'Your account', robots: { index: false, follow: false } };

const NOTICES = {
  welcome: 'Welcome to Mama & Mini! Your account is ready.',
  reset: 'Your new password is saved, and you are signed out on your other devices.',
} as const;

export default async function AccountPage({ searchParams }: { searchParams: SearchParams }) {
  const [me, recent, params] = await Promise.all([
    storeApiOrSignIn<CustomerMe>('/v1/me'),
    storeApiOrSignIn<MyOrderList>('/v1/me/orders?pageSize=3'),
    searchParams,
  ]);
  const notice = (Object.keys(NOTICES) as Array<keyof typeof NOTICES>).find((key) =>
    param(params, key),
  );
  const firstName = me.name.split(/\s+/)[0] ?? me.name;

  return (
    <AccountShell
      active="/account"
      title={`Hi, ${firstName}`}
      description="Your orders, saved addresses and favourites in one place."
      actions={
        <form action={signOut}>
          <Button type="submit" variant="secondary" leadingIcon={<LogOut />}>
            Sign out
          </Button>
        </form>
      }
    >
      <div className="grid gap-3 md:max-w-2xl">
        {notice ? <Alert tone="success">{NOTICES[notice]}</Alert> : null}
        {me.emailVerified ? null : <ConfirmEmailReminder email={me.email} />}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[2fr_1fr]">
        <section
          aria-labelledby="orders-heading"
          className="rounded-xl border border-line bg-surface p-6"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 id="orders-heading" className="text-h3 font-semibold text-ink">
              Recent orders
            </h2>
            {recent.meta.total > 0 ? (
              <Link
                href="/account/orders"
                className="text-small text-link underline underline-offset-4"
              >
                See all {recent.meta.total}
              </Link>
            ) : null}
          </div>
          {recent.data.length === 0 ? (
            <EmptyState
              illustration={<HeartDoodle className="size-12" />}
              title="No orders yet"
              description="When you place an order, you can follow every step of its journey here."
              action={
                <Link href="/" className={buttonVariants({ size: 'lg' })}>
                  Start shopping
                </Link>
              }
            />
          ) : (
            <div className="mt-4">
              <OrderCards orders={recent.data} />
            </div>
          )}
        </section>

        <section
          aria-labelledby="details-heading"
          className="rounded-xl border border-line bg-surface p-6"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 id="details-heading" className="text-h3 font-semibold text-ink">
              Your details
            </h2>
            <Link
              href="/account/profile"
              className="text-small text-link underline underline-offset-4"
            >
              Edit
            </Link>
          </div>
          <dl className="mt-4 grid gap-4 text-small">
            <div>
              <dt className="text-ink-muted">Name</dt>
              <dd className="font-medium text-ink">{me.name}</dd>
            </div>
            <div>
              <dt className="text-ink-muted">Email</dt>
              <dd className="text-ink">
                {/* Long addresses may wrap anywhere; the status note wraps only between words. */}
                <span className="font-medium wrap-anywhere">{me.email}</span>{' '}
                <span className="whitespace-nowrap text-ink-muted">
                  ({me.emailVerified ? 'confirmed' : 'not confirmed yet'})
                </span>
              </dd>
            </div>
            <div>
              <dt className="text-ink-muted">Mobile</dt>
              <dd className="font-medium text-ink">
                {me.phone ? formatPhonePK(me.phone) : 'Not added'}
              </dd>
            </div>
          </dl>
        </section>
      </div>
    </AccountShell>
  );
}
