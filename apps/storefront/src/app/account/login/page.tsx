import { SignInForm } from '@/features/account/components/account-forms';
import { AuthCard, AuthFooterLink } from '@/features/account/components/auth-card';
import { nextPath, param, withNext, type SearchParams } from '@/features/account/search-params';

export const metadata = { title: 'Sign in' };

const NOTICES = {
  signedOut: "You're signed out. See you again soon!",
  expired: 'For your security you were signed out. Please sign in again.',
} as const;

export default async function SignInPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const next = nextPath(params);
  const notice = (Object.keys(NOTICES) as Array<keyof typeof NOTICES>).find((key) =>
    param(params, key),
  );
  return (
    <AuthCard
      title="Welcome back"
      intro="Sign in to see your orders and check out faster."
      footer={
        <>
          New to Mama &amp; Mini?{' '}
          <AuthFooterLink href={withNext('/account/register', next)}>
            Create an account
          </AuthFooterLink>
        </>
      }
    >
      <SignInForm next={next} notice={notice ? NOTICES[notice] : undefined} />
    </AuthCard>
  );
}
