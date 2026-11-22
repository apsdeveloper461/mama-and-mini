import type { OrderEmailSettings, TrustClaimsSetting } from '@mm/contracts';
import { redirect } from 'next/navigation';
import { OrderEmailsForm } from '@/features/settings/components/order-emails-form';
import { TrustClaimsForm } from '@/features/settings/components/trust-claims-form';
import { adminApiOrSignIn } from '@/lib/api';
import { can, getMe } from '@/lib/me';

export const metadata = { title: 'Settings' };

export default async function SettingsPage() {
  const me = await getMe();
  if (!can(me, 'settings:write')) redirect('/');
  const [claims, orderEmails] = await Promise.all([
    adminApiOrSignIn<TrustClaimsSetting>('/v1/admin/settings/trust-claims'),
    adminApiOrSignIn<OrderEmailSettings>('/v1/admin/settings/order-emails'),
  ]);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <div>
        <h1 className="text-h1 font-semibold text-ink">Settings</h1>
        <p className="mt-1 text-small text-ink-muted">
          What the store promises customers, and which order updates they get by email.
        </p>
      </div>
      <TrustClaimsForm initial={claims} />
      <OrderEmailsForm initial={orderEmails} />
    </div>
  );
}
