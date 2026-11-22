import type { Metadata } from 'next';
import Link from 'next/link';
import { ContentPage } from '@/features/content/components/content-page';
import { POLICY } from '@/features/content/policy';

export const metadata: Metadata = {
  title: 'Returns & refunds',
  description: `Easy ${POLICY.returnDays}-day returns at Mama & Mini. How to return an item, what can be returned and how refunds are paid.`,
  alternates: { canonical: '/returns' },
};

export default function ReturnsPage() {
  return (
    <ContentPage
      path="/returns"
      kicker="Help"
      title="Returns & refunds"
      intro={
        <p>
          If something isn’t right, tell us within <strong>{POLICY.returnDays} days</strong> of
          delivery and we will make it right — with an exchange or a refund.
        </p>
      }
      sections={[
        {
          id: 'damaged',
          title: 'Damaged, wrong or missing items',
          body: (
            <>
              <p>
                Please open your parcel when it arrives. If an item is damaged, faulty, not what you
                ordered or missing, message us within{' '}
                <strong>{POLICY.reportIssueHours} hours</strong> with your order number and a few
                photos (a short unboxing video helps too).
              </p>
              <p>
                In these cases we cover the return delivery and send a replacement, or refund you in
                full including the delivery charge.
              </p>
            </>
          ),
        },
        {
          id: 'change-of-mind',
          title: 'Changed your mind?',
          body: (
            <>
              <p>
                You can return most items within {POLICY.returnDays} days of delivery if they are
                unused, in their original packaging with tags and any freebies included.
              </p>
              <p>
                For a change-of-mind return, the return delivery cost is yours and the original
                delivery charge isn’t refunded.
              </p>
            </>
          ),
        },
        {
          id: 'not-returnable',
          title: 'Items we can’t take back',
          body: (
            <>
              <p>
                For hygiene and safety, these can only be returned if they arrive damaged, faulty or
                wrong:
              </p>
              <ul>
                <li>Opened feeding items: bottles, teats, pacifiers, breast pump parts</li>
                <li>Opened diapers, wipes, baby toiletries, skincare and beauty products</li>
                <li>Innerwear, nursing bras and socks</li>
                <li>Items that have been used, washed or personalised</li>
              </ul>
            </>
          ),
        },
        {
          id: 'how',
          title: 'How to return an item',
          body: (
            <ol>
              <li>
                Message us on WhatsApp or through our <Link href="/contact">contact page</Link> with
                your order number, the item and the reason.
              </li>
              <li>We reply with the return address or arrange a pick-up where available.</li>
              <li>Pack the item securely in its original packaging and send it back.</li>
              <li>We check it within 2 working days of receiving it and let you know.</li>
            </ol>
          ),
        },
        {
          id: 'refunds',
          title: 'How refunds are paid',
          body: (
            <>
              <p>
                As you paid cash on delivery, we refund you by{' '}
                {POLICY.refundMethods.slice(0, -1).join(', ')} or {POLICY.refundMethods.at(-1)} —
                whichever you prefer. You will need to share the account name and number with us.
              </p>
              <p>
                Refunds are sent within <strong>{POLICY.refundWorkingDays} working days</strong> of
                approving your return, and we message you once it’s done. If you prefer, we can
                exchange the item instead.
              </p>
            </>
          ),
        },
        {
          id: 'refused',
          title: 'Refusing a parcel at the door',
          body: (
            <p>
              If you open your parcel and it isn’t what you ordered, you can refuse it and hand it
              back to the courier without paying. Please don’t refuse parcels without a reason —
              every refused order costs a small business like ours twice the delivery charge.
            </p>
          ),
        },
      ]}
    />
  );
}
