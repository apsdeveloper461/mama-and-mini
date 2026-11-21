import { RegisterForm } from '@/features/account/components/account-forms';
import { AuthCard, AuthFooterLink } from '@/features/account/components/auth-card';
import { nextPath, withNext, type SearchParams } from '@/features/account/search-params';

export const metadata = { title: 'Create an account' };

export default async function RegisterPage({ searchParams }: { searchParams: SearchParams }) {
  const next = nextPath(await searchParams);
  return (
    <AuthCard
      title="Create your account"
      intro="Track your orders and save your details for next time. You can always check out as a guest too."
      footer={
        <>
          Already have an account?{' '}
          <AuthFooterLink href={withNext('/account/login', next)}>Sign in</AuthFooterLink>
        </>
      }
    >
      <RegisterForm next={next} />
    </AuthCard>
  );
}
