import type { TrustClaimsSetting } from '@mm/contracts';
import { redirect } from 'next/navigation';
import { TrustClaimsForm } from '@/features/settings/components/trust-claims-form';
import { adminApiOrSignIn } from '@/lib/api';
import { can, getMe } from '@/lib/me';

export const metadata = { title: 'Settings' };

export default async function SettingsPage() {
  const me = await getMe();
  if (!can(me, 'settings:write')) redirect('/');
  const claims = await adminApiOrSignIn<TrustClaimsSetting>('/v1/admin/settings/trust-claims');

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <div>
        <h1 className="text-h1 font-semibold text-ink">Settings</h1>
        <p className="mt-1 text-small text-ink-muted">
          What the store promises customers. More settings (store profile, COD rules, emails) arrive
          with checkout.
        </p>
      </div>
      <TrustClaimsForm initial={claims} />
    </div>
  );
}
