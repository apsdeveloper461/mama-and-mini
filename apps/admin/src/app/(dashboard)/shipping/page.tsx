import type { AdminShipping } from '@mm/contracts';
import { redirect } from 'next/navigation';
import { CitiesSection } from '@/features/shipping/components/cities-section';
import { ZonesSection } from '@/features/shipping/components/zones-section';
import { adminApiOrSignIn } from '@/lib/api';
import { can, getMe } from '@/lib/me';

export const metadata = { title: 'Shipping' };

export default async function ShippingPage() {
  const me = await getMe();
  if (!can(me, 'settings:shipping')) redirect('/');
  const shipping = await adminApiOrSignIn<AdminShipping>('/v1/admin/shipping');

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5">
      <div>
        <h1 className="text-h1 font-semibold text-ink">Shipping</h1>
        <p className="mt-1 text-small text-ink-muted">
          Delivering across {shipping.country.name} only. Set each zone&apos;s fee and delivery
          time, then switch it on.
        </p>
      </div>
      <ZonesSection zones={shipping.zones} />
      <CitiesSection shipping={shipping} />
    </div>
  );
}
