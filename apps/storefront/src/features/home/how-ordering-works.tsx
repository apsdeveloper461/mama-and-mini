import { Banknote, PackageCheck, PhoneCall, ShoppingBag, type LucideIcon } from 'lucide-react';
import { ScrollStage } from '@/components/motion/scroll-stage';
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
 * How cash-on-delivery ordering works, as a row of large cards. On wide screens the section is
 * held in place while scrolling moves the row sideways, with a progress line; on phones (and under
 * reduced motion) it is a normal swipeable row.
 */
export function HowOrderingWorks({ claims }: { claims: TrustClaimKey[] }) {
  return (
    <ScrollStage className="steps-stage bg-brand-deep text-inverse" aria-labelledby="steps-heading">
      <div className="steps-sticky py-16 lg:py-0">
        <div className="container-wide">
          <p className="label-mono text-inverse/80">How ordering works</p>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-6">
            <h2
              id="steps-heading"
              className="rise-in max-w-2xl font-display font-extrabold text-[clamp(2rem,4.5vw,3.75rem)] leading-[1.05]"
            >
              Pay when it arrives, <span className="text-brand-sun">not before.</span>
            </h2>
            <p className="max-w-xs text-small text-inverse/80">
              {claims.includes('nationwideDelivery')
                ? 'Cash on delivery all over Pakistan, '
                : 'Cash on delivery, '}
              with a call from us before anything ships.
            </p>
          </div>
          <div className="mt-8 h-px w-full bg-inverse/20" aria-hidden="true">
            <div className="steps-progress h-px w-full bg-brand-sun" />
          </div>
        </div>

        <div className="container-wide mt-10 overflow-hidden lg:overflow-visible">
          {/* Swipeable on phones, so it can take keyboard focus and scroll with the arrow keys. */}
          <ol
            className="steps-track rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-sun"
            tabIndex={0}
            aria-label="Ordering steps"
          >
            {steps(claims).map(({ kicker, title, body, icon: Icon }, index) => (
              <li
                key={title}
                className="flex w-[80vw] max-w-[26rem] shrink-0 flex-col justify-between gap-10 rounded-xl border border-inverse/20 bg-inverse/10 p-6 lg:min-h-[22rem] lg:w-[30vw] lg:p-8"
              >
                <div className="flex items-start justify-between">
                  <span className="font-display font-extrabold text-[clamp(3.5rem,7vw,6rem)] leading-none text-canvas">
                    {index + 1}
                  </span>
                  <Icon aria-hidden className="size-7 text-brand-sun" strokeWidth={1.5} />
                </div>
                <div>
                  <p className="label-mono text-inverse/80">{kicker}</p>
                  <h3 className="mt-2 font-display font-extrabold text-h2 text-canvas">{title}</h3>
                  <p className="mt-2 text-small text-inverse/80">{body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </ScrollStage>
  );
}
