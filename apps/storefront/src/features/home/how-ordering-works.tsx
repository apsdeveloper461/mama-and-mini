import { Banknote, PackageCheck, PhoneCall, ShoppingBag, type LucideIcon } from 'lucide-react';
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

/** A direct, responsive set of cards that explains cash-on-delivery ordering. */
export function HowOrderingWorks({ claims }: { claims: TrustClaimKey[] }) {
  return (
    <section
      className="steps-stage bg-ink py-16 text-canvas lg:py-20"
      aria-labelledby="steps-heading"
    >
      <div className="container-wide">
        <p className="label-mono text-plum-200">How ordering works</p>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-6">
          <h2
            id="steps-heading"
            className="rise-in max-w-2xl font-display text-[clamp(2rem,4.5vw,3.75rem)] leading-[1.05]"
          >
            Pay when it arrives, <span className="text-brand-sun italic">not before.</span>
          </h2>
          <p className="max-w-xs text-small text-plum-200">
            {claims.includes('nationwideDelivery')
              ? 'Cash on delivery all over Pakistan, '
              : 'Cash on delivery, '}
            with a call from us before anything ships.
          </p>
        </div>
        <div className="mt-5 h-1 w-12 rounded-full bg-brand-sun" aria-hidden="true" />

        <ol className="steps-track mt-8" aria-label="Ordering steps">
          {steps(claims).map(({ kicker, title, body, icon: Icon }, index) => (
            <li key={title} className="steps-card">
              <div className="flex items-start justify-between">
                <span className="font-display text-[clamp(3.5rem,7vw,6rem)] leading-none text-canvas">
                  {index + 1}
                </span>
                <Icon aria-hidden className="size-7 text-brand-sun" strokeWidth={1.5} />
              </div>
              <div>
                <p className="label-mono text-plum-200">{kicker}</p>
                <h3 className="mt-2 font-display text-h2 text-canvas">{title}</h3>
                <p className="mt-2 text-small text-plum-200">{body}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
