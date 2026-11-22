import { Alert } from '@mm/ui';
import { buttonVariants } from '@mm/ui/server';
import Link from 'next/link';
import { AuthCard, AuthFooterLink } from '@/features/account/components/auth-card';
import { accountErrorMessage } from '@/features/account/messages';
import { param, type SearchParams } from '@/features/account/search-params';
import { ApiError, storeApi } from '@/lib/api/server';

// The link carries a one-time token: never send it to other sites in a Referer header.
export const metadata = { title: 'Confirm your email', referrer: 'no-referrer' };

/** Opened from the confirmation email. Opening it twice (or a mail scanner opening it) is harmless. */
export default async function VerifyEmailPage({ searchParams }: { searchParams: SearchParams }) {
  const token = param(await searchParams, 'token');
  let problem = token ? null : 'This link is incomplete. Open it again from your email.';
  if (token) {
    try {
      await storeApi('/v1/store/auth/verify-email', {
        method: 'POST',
        body: { token },
        auth: false,
      });
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      problem = accountErrorMessage(error.problem);
    }
  }

  return (
    <AuthCard
      title={problem ? "We couldn't confirm your email" : 'Email confirmed'}
      footer={<AuthFooterLink href="/">Continue shopping</AuthFooterLink>}
    >
      <div className="flex flex-col gap-5">
        {problem ? (
          <Alert tone="error">{problem} You can ask for a new link from your account page.</Alert>
        ) : (
          <Alert tone="success">Thank you! Your order updates will reach you here.</Alert>
        )}
        <Link href="/account" className={buttonVariants({ size: 'lg', fullWidth: true })}>
          Go to my account
        </Link>
      </div>
    </AuthCard>
  );
}
