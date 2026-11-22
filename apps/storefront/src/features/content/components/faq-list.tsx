import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';

export type Faq = {
  question: string;
  answer: ReactNode;
  /** Plain-text answer for search engines (the visible answer may contain links). */
  answerText: string;
};

/** schema.org FAQPage for every question on a page. */
export function faqStructuredData(faqs: Faq[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: { '@type': 'Answer', text: faq.answerText },
    })),
  };
}

/** Native disclosure widgets: keyboard and screen-reader friendly with no script. */
export function FaqList({ faqs }: { faqs: Faq[] }) {
  return (
    <div className="divide-y divide-line rounded-lg border border-line bg-surface">
      {faqs.map((faq) => (
        <details key={faq.question} className="group">
          <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 px-4 py-3 text-body font-semibold text-ink [&::-webkit-details-marker]:hidden">
            {faq.question}
            <ChevronDown
              aria-hidden
              className="size-5 shrink-0 text-ink-muted transition-transform group-open:rotate-180 motion-reduce:transition-none"
            />
          </summary>
          <div className="prose-content px-4 pb-4">{faq.answer}</div>
        </details>
      ))}
    </div>
  );
}
