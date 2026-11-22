import { Clock, MessageCircle, PackageSearch } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ContentPage } from '@/features/content/components/content-page';
import { POLICY } from '@/features/content/policy';
import { site, whatsappHref } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Contact us',
  description:
    'Talk to the Mama & Mini team on WhatsApp about orders, delivery, returns or product questions.',
  alternates: { canonical: '/contact' },
};

/** "923001234567" → "+92 300 1234567". */
function displayNumber(digits: string): string {
  return `+${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5)}`;
}

export default function ContactPage() {
  const number = site.whatsappNumber;
  const chat = number ? whatsappHref('Hi Mama & Mini, I need help with…') : null;
  return (
    <ContentPage
      path="/contact"
      kicker="Help"
      title="Contact us"
      showHelp={false}
      intro={
        <p>
          Questions about an order, a product or a gift idea? Message us — a real person from our
          team will reply.
        </p>
      }
      sections={[
        {
          id: 'before',
          title: 'Before you message',
          body: (
            <ul>
              <li>
                Have your <strong>order number</strong> ready (it starts with MM-) — it is on your
                confirmation page and email.
              </li>
              <li>
                For a damaged or wrong item, include a few photos so we can sort it out quickly.
              </li>
              <li>
                Many answers are already in our <Link href="/help">Help &amp; FAQ</Link>,{' '}
                <Link href="/delivery">delivery</Link> and <Link href="/returns">returns</Link>{' '}
                pages.
              </li>
            </ul>
          ),
        },
      ]}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-lg border border-line bg-surface p-5">
          <MessageCircle aria-hidden className="size-6 text-success" />
          <h2 className="mt-3 font-semibold text-ink">WhatsApp</h2>
          {number && chat ? (
            <>
              <p className="mt-1 text-small text-ink-muted">
                The quickest way to reach us. {displayNumber(number)}
              </p>
              <a
                href={chat}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-full bg-ink px-5 text-small font-semibold text-inverse hover:bg-ink/90"
              >
                Start a chat
              </a>
            </>
          ) : (
            <p className="mt-1 text-small text-ink-muted">
              Our WhatsApp help line opens with the store. Until then, you can track any order
              below.
            </p>
          )}
        </div>
        <div className="rounded-lg border border-line bg-surface p-5">
          <Clock aria-hidden className="size-6 text-link" />
          <h2 className="mt-3 font-semibold text-ink">Hours</h2>
          <p className="mt-1 text-small text-ink-muted">
            {POLICY.supportHours}, except public holidays. Messages sent later are answered the next
            working morning.
          </p>
        </div>
        <div className="rounded-lg border border-line bg-surface p-5 sm:col-span-2">
          <PackageSearch aria-hidden className="size-6 text-link" />
          <h2 className="mt-3 font-semibold text-ink">Where is my order?</h2>
          <p className="mt-1 text-small text-ink-muted">
            Check its status any time with your order number and mobile number.
          </p>
          <Link
            href="/track"
            className="mt-4 inline-flex min-h-12 items-center rounded-full border border-line-strong bg-surface px-5 text-small font-semibold text-ink hover:border-ink"
          >
            Track your order
          </Link>
        </div>
      </div>
    </ContentPage>
  );
}
