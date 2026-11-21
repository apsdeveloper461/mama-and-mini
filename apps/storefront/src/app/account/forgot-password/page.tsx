import { ForgotPasswordForm } from '@/features/account/components/account-forms';
import { AuthCard, AuthFooterLink } from '@/features/account/components/auth-card';

export const metadata = { title: 'Forgot your password?' };

export default function ForgotPasswordPage() {
  return (
    <AuthCard
      title="Forgot your password?"
      intro="No worries. Enter your email and we'll send you a link to choose a new one."
      footer={
        <>
          Remembered it? <AuthFooterLink href="/account/login">Sign in</AuthFooterLink>
        </>
      }
    >
      <ForgotPasswordForm />
    </AuthCard>
  );
}
