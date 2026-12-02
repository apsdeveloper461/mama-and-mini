import type { CheckoutQuote, CustomerMe, MyAddress, MyAddressList } from '@mm/contracts';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { cartOwner } from '@/features/cart/server/cart-session';
import { CheckoutForm } from '@/features/checkout/components/checkout-form';
import { getQuote } from '@/features/checkout/server/actions';
import { getCities } from '@/features/product/server/product-data';
import { ApiError, storeApi } from '@/lib/api/server';
import { whatsappHref } from '@/lib/site';

export const metadata: Metadata = { title: 'Checkout', robots: { index: false, follow: false } };

/** Signed-in customers start with their details filled in. */
async function profile(): Promise<CustomerMe | null> {
  try {
    return await storeApi<CustomerMe>('/v1/me');
  } catch (error) {
    if (error instanceof ApiError) return null;
    throw error;
  }
}

/** Saved addresses the store still delivers to, default first. */
async function savedAddresses(): Promise<MyAddress[]> {
  try {
    const list = await storeApi<MyAddressList>('/v1/me/addresses');
    return list.data.filter((address) => address.deliverable);
  } catch (error) {
    if (error instanceof ApiError) return [];
    throw error;
  }
}

export default async function CheckoutPage() {
  const owner = await cartOwner();
  const signedIn = owner.kind === 'customer';
  const [quoted, cities, me, addresses] = await Promise.all([
    getQuote(null),
    getCities(),
    signedIn ? profile() : Promise.resolve(null),
    signedIn ? savedAddresses() : Promise.resolve([]),
  ]);
  const quote: CheckoutQuote | null = quoted.ok ? quoted.quote : null;
  // Nothing to check out: back to the cart, which explains why.
  if (!quote || quote.lines.length === 0) redirect('/cart');

  return (
    <div className="container-wide pt-6 pb-16">
      <h1 className="font-display text-h1 font-extrabold text-ink">Checkout</h1>
      <p className="mt-1 text-small text-ink-muted">
        Cash on delivery across Pakistan. It takes about two minutes.
      </p>
      <div className="mt-6">
        <CheckoutForm
          initialQuote={quote}
          cities={cities}
          prefill={me ? { name: me.name, email: me.email, phone: me.phone } : null}
          signedIn={signedIn}
          savedAddresses={addresses}
          whatsappBase={whatsappHref()}
        />
      </div>
    </div>
  );
}
