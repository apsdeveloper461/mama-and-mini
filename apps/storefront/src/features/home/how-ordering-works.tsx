import { Banknote, PackageCheck, PhoneCall, ShoppingBag, type LucideIcon } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { TrustClaimKey } from '@/lib/trust';

type Step = { kicker: string; title: string; body: string; icon: LucideIcon };

/** The steps, with promises shown only once the shop has switched them on in Settings. */
function steps(claims: TrustClaimKey[]): Step[] {
  const openAndCheck = claims.includes('openAndCheck');
  const easyReturns = claims.includes('easyReturns');
  return [
    {
      kicker: 'Minute 0',
      title: 'Order in two minutes',
      body: 'No account or card needed. Your name, number and address, and that’s it.',
      icon: ShoppingBag,
    },
    {
      kicker: 'Before it ships',
      title: 'We call to confirm',
      body: 'A real person calls or WhatsApps you to check the order before anything ships.',
      icon: PhoneCall,
    },
    {
      kicker: 'Within days',
      title: 'Packed and on its way',
      body: 'Wrapped with care and sent with a courier, with a tracking number to follow.',
      icon: PackageCheck,
    },
    {
      kicker: 'At your door',
      title: openAndCheck ? 'Open, check, then pay' : 'Pay the rider in cash',
      body: [
        openAndCheck
          ? 'Look at your order first, then pay the rider in cash.'
          : 'Pay in cash when your parcel arrives.',
        easyReturns ? 'Not right? Returns are easy.' : '',
      ]
        .filter(Boolean)
        .join(' '),
      icon: Banknote,
    },
  ];
}

/**
 * How cash-on-delivery ordering works, as a numbered timeline. On wide screens the four steps sit
 * in one row joined by a line that fills as the section scrolls into view, and the cards rise in
 * one after another. On phones it is a swipeable row. Under reduced motion everything is still.
 */
export function HowOrderingWorks({ claims }: { claims: TrustClaimKey[] }) {
  return (
    <section
      aria-labelledby="steps-heading"
      className="relative overflow-hidden bg-brand-deep py-16 text-inverse lg:py-24"
    >
      <div className="container-wide">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="label-mono text-inverse/80">How ordering works</p>
            <h2
              id="steps-heading"
              className="rise-in mt-3 font-display text-[clamp(2rem,4.5vw,3.5rem)] leading-[1.05] font-extrabold tracking-tight"
            >
              Pay when it arrives, <span className="text-brand-sun">not before.</span>
            </h2>
          </div>
          <p className="max-w-xs text-small text-inverse/80">
            {claims.includes('nationwideDelivery')
              ? 'Cash on delivery all over Pakistan, '
              : 'Cash on delivery, '}
            with a call from us before anything ships.
          </p>
        </div>

        {/* Swipeable on phones, so it can take keyboard focus and scroll with the arrow keys. */}
        <ol
          className="steps-track mt-12 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-sun"
          tabIndex={0}
          aria-label="Ordering steps"
        >
          {steps(claims).map(({ kicker, title, body, icon: Icon }, index) => (
            <li key={title} className="step-item" style={{ '--i': index } as CSSProperties}>
              <span
                aria-hidden="true"
                className="relative z-10 grid size-14 place-items-center rounded-full bg-brand-sun font-display text-2xl font-extrabold text-ink shadow-e3 ring-8 ring-brand-deep"
              >
                {index + 1}
              </span>
              <div className="step-card mt-5 flex flex-1 flex-col rounded-xl border border-inverse/15 bg-inverse/[0.07] p-6 transition-[background-color,transform] duration-300 hover:-translate-y-1 hover:bg-inverse/[0.12] motion-reduce:hover:translate-y-0 lg:p-7">
                <span className="grid size-11 place-items-center rounded-full bg-inverse/10">
                  <Icon aria-hidden className="size-5 text-brand-sun" />
                </span>
                <p className="label-mono mt-6 text-brand-sun">
                  <span className="sr-only">Step {index + 1}: </span>
                  {kicker}
                </p>
                <h3 className="mt-2 font-display text-[1.5rem] leading-tight font-extrabold">
                  {title}
                </h3>
                <p className="mt-2 text-small text-inverse/80">{body}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
