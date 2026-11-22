import type { Metadata } from 'next';
import Link from 'next/link';
import { ContentPage } from '@/features/content/components/content-page';
import { POLICY } from '@/features/content/policy';
import { DeliveryEstimate } from '@/features/product/components/delivery-estimate';
import { getCities } from '@/features/product/server/product-data';

export const metadata: Metadata = {
  title: 'Delivery across Pakistan',
  description:
    'Delivery times, charges and tracking for Mama & Mini orders. We deliver across Pakistan with cash on delivery.',
  alternates: { canonical: '/delivery' },
};

export const revalidate = 3600;

export default async function DeliveryPage() {
  const cities = await getCities();
  return (
    <ContentPage
      path="/delivery"
      kicker="Help"
      title="Delivery"
      intro={
        <p>
          We deliver to cities across Pakistan through trusted courier partners. Choose your city
          below to see its delivery charge and usual delivery time.
        </p>
      }
      sections={[
        {
          id: 'times',
          title: 'How long delivery takes',
          body: (
            <>
              <p>
                Most orders arrive in <strong>{POLICY.deliveryDays}</strong> after we confirm them.
                Smaller towns and remote areas can take {POLICY.remoteDeliveryDays}.
              </p>
              <ul>
                <li>Working days are Monday to Saturday, not counting public holidays.</li>
                <li>
                  Around Eid, Ramadan and big sales couriers are busier, so please allow a day or
                  two extra.
                </li>
                <li>
                  Orders confirmed by early afternoon are usually handed to the courier the same
                  day.
                </li>
              </ul>
            </>
          ),
        },
        {
          id: 'charges',
          title: 'Delivery charges',
          body: (
            <>
              <p>
                The delivery charge depends on your city and is always shown before you place your
                order — on the product page, in your cart and at checkout. Many areas get{' '}
                <strong>free delivery</strong> above an order value; the checker above tells you if
                yours does.
              </p>
              <p>There are no hidden fees and no extra charge for paying cash on delivery.</p>
            </>
          ),
        },
        {
          id: 'confirmation',
          title: 'Order confirmation',
          body: (
            <p>
              After you order, our team calls or sends a WhatsApp message to confirm your address
              and items. Please keep your phone close — unconfirmed orders can’t be dispatched. You
              can read more on our <Link href="/cash-on-delivery">cash on delivery</Link> page.
            </p>
          ),
        },
        {
          id: 'tracking',
          title: 'Tracking your parcel',
          body: (
            <p>
              Once your parcel is on its way we email you the courier name and tracking number. You
              can also check the status any time on <Link href="/track">Track your order</Link>{' '}
              using your order number and mobile number — no account needed.
            </p>
          ),
        },
        {
          id: 'missed',
          title: 'If you miss the courier',
          body: (
            <p>
              The courier usually calls before arriving and tries again if no one is home. If a
              delivery fails twice, the parcel comes back to us and we will contact you to arrange a
              new delivery.
            </p>
          ),
        },
        {
          id: 'abroad',
          title: 'Delivery outside Pakistan',
          body: <p>At the moment we only deliver within Pakistan.</p>,
        },
      ]}
    >
      {cities.length > 0 ? (
        <div className="max-w-md">
          <DeliveryEstimate cities={cities} />
        </div>
      ) : null}
    </ContentPage>
  );
}
