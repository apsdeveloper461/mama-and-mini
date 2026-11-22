import type { Metadata } from 'next';
import Link from 'next/link';
import { ContentPage } from '@/features/content/components/content-page';
import { LAST_UPDATED_LABEL } from '@/features/content/policy';

export const metadata: Metadata = {
  title: 'Terms & conditions',
  description: 'The terms that apply when you shop at Mama & Mini.',
  alternates: { canonical: '/terms' },
};

export default function TermsPage() {
  return (
    <ContentPage
      path="/terms"
      title="Terms & conditions"
      meta={LAST_UPDATED_LABEL}
      intro={
        <p>
          These terms apply when you use this website or buy from Mama &amp; Mini. By placing an
          order you agree to them, so please read them along with our{' '}
          <Link href="/privacy">privacy policy</Link> and{' '}
          <Link href="/returns">returns policy</Link>.
        </p>
      }
      sections={[
        {
          id: 'orders',
          title: 'Placing an order',
          body: (
            <>
              <p>
                Your order is a request to buy. It is accepted once we confirm it with you by call
                or WhatsApp. We may decline or cancel an order — for example if an item is out of
                stock, the price was shown wrongly, we can’t reach you, or we suspect a fake or
                fraudulent order. If you have already paid anything, we refund it in full.
              </p>
              <p>
                You must give a correct name, reachable Pakistani mobile number and complete
                address. You must be 18 or older, or ordering with a parent’s or guardian’s
                permission.
              </p>
            </>
          ),
        },
        {
          id: 'prices',
          title: 'Prices and payment',
          body: (
            <ul>
              <li>Prices are in Pakistani rupees (PKR) and include applicable taxes.</li>
              <li>
                The delivery charge for your city is shown before you place the order. The total at
                checkout is the amount you pay.
              </li>
              <li>
                Payment is by cash on delivery. Prices and offers can change, but never on an order
                we have already confirmed.
              </li>
              <li>Promo codes have their own conditions and only one can be used per order.</li>
            </ul>
          ),
        },
        {
          id: 'products',
          title: 'Products',
          body: (
            <p>
              We describe and photograph products as accurately as we can, but colours can look
              slightly different on screens and hand-made or natural items can vary a little. Please
              follow the age guidance and safety instructions for toys and baby products, and always
              supervise young children.
            </p>
          ),
        },
        {
          id: 'delivery',
          title: 'Delivery',
          body: (
            <p>
              Delivery times are estimates and can be affected by couriers, weather, holidays or
              events beyond our control. Ownership and risk pass to you when the parcel is handed
              over and paid for. See our <Link href="/delivery">delivery page</Link>.
            </p>
          ),
        },
        {
          id: 'cancellations',
          title: 'Cancellations and returns',
          body: (
            <p>
              You can cancel an order until it is packed. Returns and refunds follow our{' '}
              <Link href="/returns">returns policy</Link>, which does not affect any rights you have
              under Pakistani consumer protection law.
            </p>
          ),
        },
        {
          id: 'accounts',
          title: 'Your account',
          body: (
            <p>
              Keep your password private and tell us if you think someone else has used your
              account. We may suspend accounts or block cash on delivery for numbers that misuse the
              store, for example by repeatedly refusing parcels without a reason.
            </p>
          ),
        },
        {
          id: 'reviews',
          title: 'Reviews and photos',
          body: (
            <p>
              Reviews must be honest and about the product. By posting a review or photo you let us
              show it on our website and social media. We may remove reviews that are abusive,
              off-topic or share personal details.
            </p>
          ),
        },
        {
          id: 'site',
          title: 'Using this website',
          body: (
            <p>
              The content, photos and design of this website belong to Mama &amp; Mini or our
              suppliers and may not be copied for commercial use. Please don’t misuse the site, for
              example by placing fake orders or trying to break its security.
            </p>
          ),
        },
        {
          id: 'liability',
          title: 'Our responsibility',
          body: (
            <p>
              We are responsible for delivering the products you ordered as described. We are not
              responsible for losses we could not reasonably foresee, and nothing in these terms
              limits liability that cannot be limited by law.
            </p>
          ),
        },
        {
          id: 'law',
          title: 'Governing law',
          body: (
            <p>
              These terms are governed by the laws of Pakistan. If there’s a problem, please{' '}
              <Link href="/contact">contact us</Link> first — most things can be solved with a
              message.
            </p>
          ),
        },
      ]}
    />
  );
}
