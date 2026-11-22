import type { MyProfile } from '@mm/contracts';
import { AccountShell } from '@/features/account/components/account-shell';
import { PasswordForm, ProfileForm } from '@/features/account/components/profile-forms';
import { storeApiOrSignIn } from '@/lib/api/server';

export const metadata = { title: 'Your profile', robots: { index: false, follow: false } };

export default async function ProfilePage() {
  const profile = await storeApiOrSignIn<MyProfile>('/v1/me/profile');
  return (
    <AccountShell active="/account/profile" title="Your profile">
      <div className="grid gap-6 xl:grid-cols-2">
        <section
          aria-labelledby="details-heading"
          className="rounded-xl border border-line bg-surface p-6"
        >
          <h2 id="details-heading" className="text-h3 font-semibold text-ink">
            Your details
          </h2>
          <div className="mt-4">
            <ProfileForm profile={profile} />
          </div>
        </section>
        <section
          aria-labelledby="password-heading"
          className="rounded-xl border border-line bg-surface p-6"
        >
          <h2 id="password-heading" className="text-h3 font-semibold text-ink">
            Password
          </h2>
          <p className="mt-1 text-small text-ink-muted">
            Changing it signs you out on your other phones and computers.
          </p>
          <div className="mt-4">
            <PasswordForm />
          </div>
        </section>
      </div>
    </AccountShell>
  );
}
