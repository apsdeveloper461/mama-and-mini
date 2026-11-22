import type { Metadata } from 'next';
import Link from 'next/link';
import { ContentPage } from '@/features/content/components/content-page';
import { POLICY } from '@/features/content/policy';

export const metadata: Metadata = {
  title: 'Cash on delivery',
  description:
    'Pay in cash when your Mama & Mini order arrives. Open and check your parcel before you pay, anywhere in Pakistan.',
  alternates: { canonical: '/cash-on-delivery' },
};

export default function CashOnDeliveryPage() {
  return (
    <ContentPage
      path="/cash-on-delivery"
      kicker="Help"
      title="Cash on delivery"
      intro={
        <p>
          Pay in cash when your order reaches your door — no card, no advance and no extra fee for
          paying this way.
        </p>
      }
      sections={[
        {
          id: 'how',
          title: 'How it works',
          body: (
            <ol>
              <li>
                Add items to your cart and check out with your name, mobile number and address.
              </li>
              <li>
                Our team calls or WhatsApps you to confirm the order — usually the same or next
                working day.
              </li>
              <li>
                We pack and hand your parcel to the courier, and email you the tracking number.
              </li>
              <li>
                Open and check your parcel, then pay the rider the exact amount on your order.
              </li>
            </ol>
          ),
        },
        {
          id: 'open-and-check',
          title: 'Open & check before you pay',
          body: (
            <>
              <p>
                You are welcome to open the parcel in front of the rider and check that the items
                match your order before paying. If something is wrong or damaged, you can refuse it
                and pay nothing.
              </p>
              <p>
                Please check the outside of the parcel too — if the seal is broken or the box is
                badly damaged, refuse it and let us know.
              </p>
              <p>
                Some couriers ask riders not to wait for long, so a quick check of the items is
                best. Anything you notice later, message us within {POLICY.reportIssueHours} hours —
                see our <Link href="/returns">returns policy</Link>.
              </p>
            </>
          ),
        },
        {
          id: 'confirmation',
          title: 'Why we confirm every order',
          body: (
            <p>
              A quick confirmation call keeps fake and duplicate orders away, so real customers get
              their parcels sooner and prices stay low. If we can’t reach you after a few tries, we
              may cancel the order — you are always welcome to order again.
            </p>
          ),
        },
        {
          id: 'limits',
          title: 'Order limits',
          body: (
            <>
              <p>
                Cash on delivery is available on orders up to the limit shown at checkout. For a
                larger order, message us on WhatsApp and we will help you place it.
              </p>
              <p>
                To keep things fair for everyone, a mobile number can have only a few unconfirmed or
                undelivered orders at a time.
              </p>
            </>
          ),
        },
        {
          id: 'tips',
          title: 'Tips for a smooth delivery',
          body: (
            <ul>
              <li>Keep the exact amount ready — riders often don’t carry change.</li>
              <li>Add a nearby landmark to your address so the rider can find you easily.</li>
              <li>Make sure the mobile number you give us is switched on and reachable.</li>
              <li>
                If someone else will receive the parcel, tell them the amount and ask them to check
                it before paying.
              </li>
            </ul>
          ),
        },
      ]}
    />
  );
}
