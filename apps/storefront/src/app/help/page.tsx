import type { Metadata } from 'next';
import Link from 'next/link';
import { ContentPage } from '@/features/content/components/content-page';
import { FaqList, faqStructuredData, type Faq } from '@/features/content/components/faq-list';
import { POLICY } from '@/features/content/policy';
import { JsonLd } from '@/lib/seo';

export const metadata: Metadata = {
  title: 'Help & FAQ',
  description:
    'Answers to common questions about ordering, cash on delivery, delivery times, returns and refunds at Mama & Mini.',
  alternates: { canonical: '/help' },
};

const GROUPS: Array<{ id: string; title: string; faqs: Faq[] }> = [
  {
    id: 'ordering',
    title: 'Ordering',
    faqs: [
      {
        question: 'Do I need an account to order?',
        answer: (
          <p>
            No. You can check out as a guest with just your name, mobile number and address. An
            account lets you see your order history, save addresses and keep a wishlist.
          </p>
        ),
        answerText:
          'No. You can check out as a guest with your name, mobile number and address. An account lets you see order history, save addresses and keep a wishlist.',
      },
      {
        question: 'How do I know my order went through?',
        answer: (
          <p>
            You see a confirmation page with your order number straight away, and we email you if
            you gave us an email address. Our team then calls or WhatsApps you to confirm.
          </p>
        ),
        answerText:
          'You see a confirmation page with your order number, and we email you if you gave an email address. Our team then calls or WhatsApps you to confirm.',
      },
      {
        question: 'Can I change or cancel my order?',
        answer: (
          <p>
            Yes, until it is packed. Message us on WhatsApp with your order number and we will
            update or cancel it. Once it is with the courier you can still refuse it at the door.
          </p>
        ),
        answerText:
          'Yes, until it is packed. Message us on WhatsApp with your order number and we will update or cancel it. Once it is with the courier you can refuse it at the door.',
      },
      {
        question: 'Are your products original?',
        answer: (
          <p>
            Every product is sourced and checked by our team before it is listed. Where a product
            carries a brand name, it is the genuine item. If anything doesn’t match its description,
            you can return it.
          </p>
        ),
        answerText:
          'Every product is sourced and checked by our team before it is listed. Branded products are genuine, and anything that does not match its description can be returned.',
      },
      {
        question: 'Are the toys safe for my child’s age?',
        answer: (
          <p>
            Each toy shows a recommended age on its product page. Please follow it — toys with small
            parts are not suitable for children under 3. You can also{' '}
            <Link href="/age/newborn">shop by age</Link>.
          </p>
        ),
        answerText:
          'Each toy shows a recommended age on its product page. Toys with small parts are not suitable for children under 3. You can also shop by age.',
      },
    ],
  },
  {
    id: 'payment',
    title: 'Payment',
    faqs: [
      {
        question: 'How can I pay?',
        answer: (
          <p>
            Cash on delivery, anywhere we deliver in Pakistan. You pay the rider when your parcel
            arrives. <Link href="/cash-on-delivery">How cash on delivery works</Link>.
          </p>
        ),
        answerText:
          'Cash on delivery, anywhere we deliver in Pakistan. You pay the rider when your parcel arrives.',
      },
      {
        question: 'Can I open the parcel before paying?',
        answer: (
          <p>
            Yes. Open it in front of the rider and check your items. If something is wrong, refuse
            it and pay nothing.
          </p>
        ),
        answerText:
          'Yes. Open it in front of the rider and check your items. If something is wrong, refuse it and pay nothing.',
      },
      {
        question: 'Is there an extra charge for cash on delivery?',
        answer: (
          <p>
            No. You pay the product price and the delivery charge shown at checkout — nothing more.
          </p>
        ),
        answerText: 'No. You pay the product price and the delivery charge shown at checkout.',
      },
      {
        question: 'Do prices include tax?',
        answer: <p>Yes, all prices are in Pakistani rupees and include any applicable taxes.</p>,
        answerText: 'Yes, all prices are in Pakistani rupees and include any applicable taxes.',
      },
    ],
  },
  {
    id: 'delivery',
    title: 'Delivery',
    faqs: [
      {
        question: 'How long will delivery take?',
        answer: (
          <p>
            Usually {POLICY.deliveryDays} after your order is confirmed, and{' '}
            {POLICY.remoteDeliveryDays} for remote areas. See{' '}
            <Link href="/delivery">delivery times and charges</Link> for your city.
          </p>
        ),
        answerText: `Usually ${POLICY.deliveryDays} after your order is confirmed, and ${POLICY.remoteDeliveryDays} for remote areas.`,
      },
      {
        question: 'How much is delivery?',
        answer: (
          <p>
            It depends on your city and is shown on every product page and at checkout before you
            order. Many cities get free delivery above an order value.
          </p>
        ),
        answerText:
          'It depends on your city and is shown on product pages and at checkout before you order. Many cities get free delivery above an order value.',
      },
      {
        question: 'How do I track my order?',
        answer: (
          <p>
            Use <Link href="/track">Track your order</Link> with your order number and mobile
            number. We also email you the courier tracking number once it ships.
          </p>
        ),
        answerText:
          'Use Track your order with your order number and mobile number. We also email the courier tracking number once it ships.',
      },
      {
        question: 'Do you deliver outside Pakistan?',
        answer: <p>Not yet — we deliver within Pakistan only.</p>,
        answerText: 'Not yet. We deliver within Pakistan only.',
      },
    ],
  },
  {
    id: 'returns',
    title: 'Returns & refunds',
    faqs: [
      {
        question: 'What is your return policy?',
        answer: (
          <p>
            You can return most unused items within {POLICY.returnDays} days of delivery. Some
            hygiene items can only be returned if faulty. Read the full{' '}
            <Link href="/returns">returns policy</Link>.
          </p>
        ),
        answerText: `You can return most unused items within ${POLICY.returnDays} days of delivery. Some hygiene items can only be returned if faulty.`,
      },
      {
        question: 'My item arrived damaged or wrong. What do I do?',
        answer: (
          <p>
            Message us within {POLICY.reportIssueHours} hours with your order number and photos. We
            will send a replacement or a full refund, and cover the return delivery.
          </p>
        ),
        answerText: `Message us within ${POLICY.reportIssueHours} hours with your order number and photos. We send a replacement or a full refund and cover the return delivery.`,
      },
      {
        question: 'How will I get my refund?',
        answer: (
          <p>
            By {POLICY.refundMethods.slice(0, -1).join(', ')} or {POLICY.refundMethods.at(-1)},
            within {POLICY.refundWorkingDays} working days of approving the return.
          </p>
        ),
        answerText: `By ${POLICY.refundMethods.join(', ')}, within ${POLICY.refundWorkingDays} working days of approving the return.`,
      },
    ],
  },
];

export default function HelpPage() {
  return (
    <ContentPage
      path="/help"
      kicker="Help"
      title="Help & FAQ"
      intro={<p>Quick answers to the questions moms ask us most.</p>}
    >
      <nav aria-label="Help topics" className="flex flex-wrap gap-2">
        {GROUPS.map((group) => (
          <a
            key={group.id}
            href={`#${group.id}`}
            className="inline-flex min-h-11 items-center rounded-full border border-line-strong bg-surface px-4 text-small font-medium text-ink hover:border-ink"
          >
            {group.title}
          </a>
        ))}
      </nav>
      <JsonLd data={faqStructuredData(GROUPS.flatMap((group) => group.faqs))} />
      {GROUPS.map((group) => (
        <section key={group.id} id={group.id} className="scroll-mt-28">
          <h2 className="mb-4 font-display text-h3 font-extrabold text-ink">{group.title}</h2>
          <FaqList faqs={group.faqs} />
        </section>
      ))}
    </ContentPage>
  );
}
