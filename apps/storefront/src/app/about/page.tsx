import { Button } from '@mm/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ContentPage } from '@/features/content/components/content-page';

export const metadata: Metadata = {
  title: 'About us',
  description:
    'Mama & Mini is a Pakistani online store for baby care, kids’ toys, home, kitchen and self-care — hand-picked, honestly priced and delivered with cash on delivery.',
  alternates: { canonical: '/about' },
};

const PROMISES = [
  {
    title: 'Hand-picked, not bulk-listed',
    text: 'We only list products we would give our own family. If something doesn’t meet the mark, it doesn’t go on the shelf.',
  },
  {
    title: 'Honest prices',
    text: 'Fair everyday prices in rupees, with real sales — never a made-up “was” price to rush you.',
  },
  {
    title: 'Pay when it arrives',
    text: 'Cash on delivery across Pakistan, and you can open the parcel and check it before you pay.',
  },
  {
    title: 'Real people to talk to',
    text: 'Questions, sizes, a gift idea — message us on WhatsApp and someone from our team replies.',
  },
];

export default function AboutPage() {
  return (
    <ContentPage
      path="/about"
      kicker="Our story"
      title="About Mama & Mini"
      intro={
        <p>
          We are a small Pakistani team building the store we wished we had: one trusted place for
          everything a mama needs — for her little ones, for her home and for herself.
        </p>
      }
      sections={[
        {
          id: 'why',
          title: 'Why we started',
          body: (
            <>
              <p>
                Shopping online for a baby or a busy home in Pakistan often means scrolling through
                hundreds of copies of the same product, guessing which photos are real, and hoping
                the parcel matches the picture. Moms told us they wanted fewer, better choices from
                someone they could actually talk to.
              </p>
              <p>
                So Mama &amp; Mini brings together baby care, toys and learning, kids’ wear, kitchen
                helpers, home décor, small gadgets and self-care for mama — each one checked by us
                for quality, safety and value before it is listed.
              </p>
            </>
          ),
        },
        {
          id: 'promise',
          title: 'What we promise',
          body: (
            <ul className="!list-none !pl-0 grid gap-4 sm:grid-cols-2">
              {PROMISES.map((promise) => (
                <li
                  key={promise.title}
                  className="!mt-0 rounded-lg border border-line bg-surface p-4"
                >
                  <p className="font-semibold text-ink">{promise.title}</p>
                  <p className="mt-1 text-small text-ink-muted">{promise.text}</p>
                </li>
              ))}
            </ul>
          ),
        },
        {
          id: 'who',
          title: 'Who we shop for',
          body: (
            <p>
              New and expecting moms, parents of toddlers and school-going kids, families getting
              ready for Eid and birthdays, and anyone looking for a thoughtful gift. We deliver to
              cities across Pakistan, from Karachi to Gilgit.
            </p>
          ),
        },
      ]}
    >
      <div className="flex flex-wrap gap-3">
        <Button asChild size="lg">
          <Link href="/collections/new-arrivals">See what’s new</Link>
        </Button>
        <Button asChild size="lg" variant="secondary">
          <Link href="/help">How ordering works</Link>
        </Button>
      </div>
    </ContentPage>
  );
}
