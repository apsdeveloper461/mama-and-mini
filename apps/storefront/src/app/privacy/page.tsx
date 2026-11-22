import type { Metadata } from 'next';
import Link from 'next/link';
import { ContentPage } from '@/features/content/components/content-page';
import { LAST_UPDATED_LABEL } from '@/features/content/policy';

export const metadata: Metadata = {
  title: 'Privacy policy',
  description:
    'How Mama & Mini collects, uses and protects your personal information when you shop with us.',
  alternates: { canonical: '/privacy' },
};

export default function PrivacyPage() {
  return (
    <ContentPage
      path="/privacy"
      title="Privacy policy"
      meta={LAST_UPDATED_LABEL}
      intro={
        <p>
          We collect only what we need to deliver your orders and look after you, and we never sell
          your information. This page explains what we collect, why, and the choices you have.
        </p>
      }
      sections={[
        {
          id: 'collect',
          title: 'What we collect',
          body: (
            <ul>
              <li>
                <strong>Order details:</strong> your name, mobile number, delivery address, optional
                email, the items you buy and the amounts.
              </li>
              <li>
                <strong>Account details</strong> (if you create one): name, email, mobile number,
                saved addresses and wishlist. Passwords are stored only in scrambled (hashed) form —
                we can never see them.
              </li>
              <li>
                <strong>Messages:</strong> what you send us on WhatsApp or email, including photos
                for returns.
              </li>
              <li>
                <strong>Technical data:</strong> basic device and browser information, your IP
                address and the pages you visit, used to keep the site secure and working.
              </li>
            </ul>
          ),
        },
        {
          id: 'use',
          title: 'How we use it',
          body: (
            <ul>
              <li>To confirm, pack, deliver and support your orders, returns and refunds.</li>
              <li>To send emails about your account and orders (these can’t be switched off).</li>
              <li>To prevent fake orders, fraud and abuse of the site.</li>
              <li>To understand what shoppers look for and improve the store.</li>
            </ul>
          ),
        },
        {
          id: 'share',
          title: 'Who we share it with',
          body: (
            <>
              <p>We share only what each partner needs to do its job for us:</p>
              <ul>
                <li>
                  <strong>Courier companies</strong> — your name, phone, address and the amount to
                  collect, so they can deliver your parcel.
                </li>
                <li>
                  <strong>Service providers</strong> that host our website and database, send our
                  emails and protect the site from bots. Some of them store data outside Pakistan.
                </li>
                <li>
                  <strong>Authorities</strong>, only when the law requires it.
                </li>
              </ul>
              <p>We do not sell or rent your personal information to anyone.</p>
            </>
          ),
        },
        {
          id: 'cookies',
          title: 'Cookies',
          body: (
            <p>
              We use a small number of essential cookies to keep you signed in, remember your cart
              and protect forms from bots. The site doesn’t work properly without them. If we add
              analytics or advertising cookies in future, we will update this page and ask for your
              consent where needed.
            </p>
          ),
        },
        {
          id: 'keep',
          title: 'How long we keep it',
          body: (
            <ul>
              <li>Order records: as long as required for tax and accounting.</li>
              <li>Accounts: until you ask us to delete yours.</li>
              <li>Carts: deleted after 30 days of inactivity.</li>
              <li>Sign-in sessions: deleted shortly after they expire.</li>
            </ul>
          ),
        },
        {
          id: 'security',
          title: 'Keeping it safe',
          body: (
            <p>
              Our site uses encrypted connections (HTTPS), access to customer data is limited to
              staff who need it, and every staff action on an order is logged. No system is
              perfectly secure, but we work hard to protect your information.
            </p>
          ),
        },
        {
          id: 'rights',
          title: 'Your choices',
          body: (
            <p>
              You can ask us for a copy of your information, ask us to correct it, or ask us to
              delete your account. <Link href="/contact">Contact us</Link> and we will respond
              within 30 days. We keep order records we are legally required to keep.
            </p>
          ),
        },
        {
          id: 'children',
          title: 'Children',
          body: (
            <p>
              Our products are for families, but the store is meant for adults. We don’t knowingly
              collect information from children. Please don’t include a child’s face in review
              photos unless you are their parent or guardian and are happy for it to be public.
            </p>
          ),
        },
        {
          id: 'changes',
          title: 'Changes to this policy',
          body: (
            <p>
              We may update this policy from time to time. The date at the top shows the latest
              version.
            </p>
          ),
        },
      ]}
    />
  );
}
