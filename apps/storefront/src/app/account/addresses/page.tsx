import type { MyAddressList, MyProfile } from '@mm/contracts';
import { AccountShell } from '@/features/account/components/account-shell';
import { AddressBook } from '@/features/account/components/address-book';
import { getCities } from '@/features/product/server/product-data';
import { storeApiOrSignIn } from '@/lib/api/server';

export const metadata = { title: 'Your addresses', robots: { index: false, follow: false } };

export default async function AddressesPage() {
  const [list, profile, cities] = await Promise.all([
    storeApiOrSignIn<MyAddressList>('/v1/me/addresses'),
    storeApiOrSignIn<MyProfile>('/v1/me/profile'),
    getCities(),
  ]);
  return (
    <AccountShell
      active="/account/addresses"
      title="Your addresses"
      description="Your default address is filled in for you at checkout."
    >
      <AddressBook
        addresses={list.data}
        cities={cities}
        prefill={{ name: profile.name, phone: profile.phone ?? '' }}
      />
    </AccountShell>
  );
}
