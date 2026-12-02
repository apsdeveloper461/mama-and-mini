import { formatPhonePK } from '@mm/utils';
import { ArrowRight, MessageCircle } from 'lucide-react';
import { site, whatsappHref } from '@/lib/site';

/**
 * "Not sure what to pick?": a bold band that sends shoppers to a real person on WhatsApp. It only
 * appears once the shop's WhatsApp number is set (or, in design preview, links to the contact page).
 */
export function WhatsAppBand() {
  const href = whatsappHref('Assalam-o-Alaikum! Can you help me choose something?');
  if (!href) return null;
  const number = site.whatsappNumber ? formatPhonePK(`+${site.whatsappNumber}`) : null;
  const external = href.startsWith('https://');

  return (
    <section aria-labelledby="help-heading" className="bg-brand-sun text-ink">
      <div className="container-wide grid items-center gap-8 py-14 lg:grid-cols-2 lg:py-20">
        <div>
          <p className="label-mono">Need a hand?</p>
          <h2
            id="help-heading"
            className="rise-in mt-3 font-display font-extrabold text-[clamp(2rem,4.5vw,3.5rem)] leading-[1.05]"
          >
            Not sure what to pick? <span className="text-brand-deep">Ask a real person.</span>
          </h2>
        </div>
        <div>
          <a
            href={href}
            target={external ? '_blank' : undefined}
            rel={external ? 'noopener noreferrer' : undefined}
            className="group inline-flex items-center gap-3 font-display font-extrabold text-[clamp(1.75rem,4vw,3rem)] leading-none underline decoration-2 underline-offset-8 hover:decoration-4"
          >
            <MessageCircle aria-hidden className="size-9 shrink-0" strokeWidth={1.5} />
            {number ?? 'Message us on WhatsApp'}
            <ArrowRight
              aria-hidden
              className="size-7 transition-transform group-hover:translate-x-1"
            />
          </a>
          <p className="mt-4 max-w-md text-small">
            Sizes, ages, gift ideas or an order you’ve placed: send us a message and a member of our
            team will reply.
          </p>
        </div>
      </div>
    </section>
  );
}
