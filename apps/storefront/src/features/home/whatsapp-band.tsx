import { formatPhonePK } from '@mm/utils';
import { ArrowRight, CheckCheck, MessageCircle } from 'lucide-react';
import Image from 'next/image';
import { site, whatsappHref } from '@/lib/site';

const TOPICS = ['Sizes & ages', 'Gift ideas', 'Is it in stock?', 'My order'] as const;

/**
 * "Not sure what to pick?": a sunny card that sends shoppers to a real person on WhatsApp, beside
 * a photo with an example chat. It only appears once the shop's WhatsApp number is set (or, in
 * design preview, links to the contact page).
 */
export function WhatsAppBand() {
  const href = whatsappHref('Assalam-o-Alaikum! Can you help me choose something?');
  if (!href) return null;
  const number = site.whatsappNumber ? formatPhonePK(`+${site.whatsappNumber}`) : null;
  const external = href.startsWith('https://');

  return (
    <section aria-labelledby="help-heading" className="py-14 lg:py-20">
      <div className="container-wide">
        <div className="relative isolate grid items-center gap-10 overflow-hidden rounded-xl bg-brand-sun p-6 sm:p-10 lg:grid-cols-[1.1fr_1fr] lg:gap-12 lg:p-14">
          <span
            aria-hidden="true"
            className="absolute -top-24 -left-24 -z-10 size-72 rounded-full bg-surface/30 blur-2xl"
          />
          <div>
            <p className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3 py-1 text-caption font-bold tracking-wide text-inverse uppercase">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-brand-sun" />
              Need a hand?
            </p>
            <h2
              id="help-heading"
              className="rise-in mt-4 font-display text-[clamp(2rem,4.5vw,3.5rem)] leading-[1.02] font-extrabold tracking-tight text-ink"
            >
              Not sure what to pick? <span className="text-brand-deep">Ask a real person.</span>
            </h2>
            <p className="mt-4 max-w-md text-body text-ink">
              Send us a message and a member of our team will reply.
            </p>
            <ul className="mt-5 flex flex-wrap gap-2" aria-label="We can help with">
              {TOPICS.map((topic) => (
                <li
                  key={topic}
                  className="rounded-full bg-surface/70 px-3.5 py-1.5 text-meta font-semibold text-ink"
                >
                  {topic}
                </li>
              ))}
            </ul>
            <div className="mt-8 flex flex-col items-start gap-3 sm:flex-row sm:items-center">
              <a
                href={href}
                target={external ? '_blank' : undefined}
                rel={external ? 'noopener noreferrer' : undefined}
                className="group inline-flex h-14 items-center gap-3 rounded-full bg-ink pr-6 pl-2 font-bold text-inverse shadow-e3 transition-transform hover:-translate-y-0.5 motion-reduce:hover:translate-y-0"
              >
                <span className="grid size-10 place-items-center rounded-full bg-brand-sun text-ink">
                  <MessageCircle aria-hidden className="size-5" />
                </span>
                Chat with us on WhatsApp
                <ArrowRight
                  aria-hidden
                  className="size-5 transition-transform group-hover:translate-x-1"
                />
              </a>
              {number ? (
                <p className="text-small font-semibold text-ink">
                  or save <span className="tabular-nums">{number}</span>
                </p>
              ) : null}
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-md lg:mr-0">
            <div className="relative aspect-square overflow-hidden rounded-[2rem] border-8 border-surface shadow-e3 lg:rotate-2">
              <Image
                src="/images/home/help-whatsapp.webp"
                alt="A smiling woman reading a message on her phone"
                fill
                sizes="(min-width: 1024px) 28rem, 90vw"
                className="object-cover"
              />
            </div>
            {/* An example conversation, decorative only. */}
            <div aria-hidden="true">
              <p className="chat-bubble absolute top-6 -left-2 max-w-[15rem] rounded-2xl rounded-bl-sm bg-surface px-4 py-3 text-small text-ink shadow-e3 sm:-left-10">
                Assalam-o-Alaikum! Which feeding bottle is best for a 3-month-old?
              </p>
              <p className="chat-bubble chat-bubble-late absolute -right-2 bottom-8 max-w-[15rem] rounded-2xl rounded-br-sm bg-action px-4 py-3 text-small text-action-ink shadow-e3 sm:-right-6">
                Walaikum Assalam! The anti-colic one is made for 0 to 6 months. Shall I send the
                link?
                <span className="mt-1 flex items-center justify-end gap-1 text-caption text-action-ink">
                  Mama &amp; Mini <CheckCheck className="size-3.5" />
                </span>
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
