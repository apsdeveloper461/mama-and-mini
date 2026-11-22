import { ResetPasswordForm } from '@/features/account/components/account-forms';
import { AuthCard } from '@/features/account/components/auth-card';
import { param, type SearchParams } from '@/features/account/search-params';

// The link carries a one-time token: never send it to other sites in a Referer header.
export const metadata = { title: 'Choose a new password', referrer: 'no-referrer' };

export default async function ResetPasswordPage({ searchParams }: { searchParams: SearchParams }) {
  const token = param(await searchParams, 'token') ?? '';
  return (
    <AuthCard
      title="Choose a new password"
      intro="You'll stay signed in here, and we'll sign you out on your other devices."
    >
      <ResetPasswordForm token={token} />
    </AuthCard>
  );
}
