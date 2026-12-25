import { Button } from '@mm/ui';
import {
  ArrowRight,
  Banknote,
  PackageCheck,
  PhoneCall,
  ShieldCheck,
  ShoppingBag,
  type LucideIcon,
} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import type { TrustClaimKey } from '@/lib/trust';

type Step = {
  kicker: string;
  title: string;
  body: string;
  icon: LucideIcon;
  photo: { src: string; alt: string };
};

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
      photo: { src: '/images/home/step-order.webp', alt: 'A woman smiling at her phone' },
    },
    {
      kicker: 'Before it ships',
      title: 'We call to confirm',
      body: 'A real person calls or WhatsApps you to check the order before anything ships.',
      icon: PhoneCall,
      photo: { src: '/images/home/step-call.webp', alt: 'A young woman smiling on a phone call' },
    },
    {
      kicker: 'Within days',
      title: 'Packed and on its way',
      body: 'Wrapped with care and sent with a courier, with a tracking number to follow.',
      icon: PackageCheck,
      photo: { src: '/images/home/step-packed.webp', alt: 'Hands tying string around a parcel' },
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
      photo: { src: '/images/home/step-door.webp', alt: 'A parcel being handed over at the door' },
    },
  ];
}

/**
 * How cash-on-delivery ordering works: four photo cards with big step numbers on a blush band.
 * On wide screens the cards sit in one row and rise in one after another as the section scrolls
 * into view; on phones it is a swipeable row. Under reduced motion everything is still.
 */
export function HowOrderingWorks({ claims }: { claims: TrustClaimKey[] }) {
  return (
    <section
      aria-labelledby="steps-heading"
      className="relative isolate overflow-hidden bg-mama py-16 lg:py-24"
    >
      {/* Soft colour blooms behind the cards. */}
      <span
        aria-hidden="true"
        className="absolute -top-32 -right-24 -z-10 size-96 rounded-full bg-brand-sun/30 blur-3xl"
      />
      <span
        aria-hidden="true"
        className="absolute -bottom-40 -left-24 -z-10 size-[28rem] rounded-full bg-brand-mint/30 blur-3xl"
      />

      <div className="container-wide">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1 text-caption font-bold tracking-wide text-accent uppercase shadow-e1">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
              How ordering works
            </p>
            <h2
              id="steps-heading"
              className="rise-in mt-3 font-display text-[clamp(2rem,4.5vw,3.5rem)] leading-[1.05] font-extrabold tracking-tight text-ink"
            >
              Pay when it arrives, <span className="marker">not before.</span>
            </h2>
          </div>
          <div className="flex max-w-sm items-start gap-3 rounded-lg bg-surface p-4 shadow-e2">
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-mini text-success">
              <ShieldCheck aria-hidden className="size-5" />
            </span>
            <p className="text-small text-ink-muted">
              <span className="block font-bold text-ink">Cash on delivery</span>
              {claims.includes('nationwideDelivery') ? 'All over Pakistan, with ' : 'With '}a call
              from us before anything ships.
            </p>
          </div>
        </div>

        {/* Swipeable on phones, so it can take keyboard focus and scroll with the arrow keys. */}
        <ol
          className="steps-track mt-12 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
          tabIndex={0}
          aria-label="Ordering steps"
        >
          {steps(claims).map(({ kicker, title, body, icon: Icon, photo }, index) => (
            <li key={title} className="step-item" style={{ '--i': index } as CSSProperties}>
              <article className="step-card group flex h-full flex-col rounded-xl bg-surface shadow-e2 transition-shadow duration-300 hover:shadow-e3">
                <div className="relative">
                  <div className="relative aspect-[4/3] overflow-hidden rounded-t-xl">
                    <Image
                      src={photo.src}
                      alt={photo.alt}
                      fill
                      sizes="(min-width: 1024px) 24vw, 80vw"
                      className="object-cover transition-transform duration-700 ease-enter group-hover:scale-105 motion-reduce:group-hover:scale-100"
                    />
                    <span className="absolute top-3 left-3 rounded-full bg-surface/95 px-3 py-1 text-caption font-bold tracking-wide text-ink uppercase shadow-e1">
                      {kicker}
                    </span>
                  </div>
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-5 grid size-14 translate-y-1/2 place-items-center rounded-full bg-brand-sun font-display text-2xl font-extrabold text-ink ring-4 ring-surface"
                  >
                    {index + 1}
                  </span>
                  <span
                    aria-hidden="true"
                    className="absolute right-5 bottom-0 grid size-10 translate-y-1/2 place-items-center rounded-full bg-mama text-accent ring-4 ring-surface"
                  >
                    <Icon className="size-5" />
                  </span>
                </div>
                <div className="flex flex-1 flex-col px-5 pt-10 pb-6">
                  <h3 className="font-display text-[1.35rem] leading-tight font-extrabold text-ink">
                    <span className="sr-only">Step {index + 1}: </span>
                    {title}
                  </h3>
                  <p className="mt-2 text-small text-ink-muted">{body}</p>
                </div>
              </article>
            </li>
          ))}
        </ol>

        <div className="mt-10 flex flex-col items-start gap-4 sm:flex-row sm:items-center">
          <Button asChild size="lg">
            <Link href="/collections/new-arrivals">
              Start shopping
              <ArrowRight aria-hidden />
            </Link>
          </Button>
          <Link
            href="/cash-on-delivery"
            className="text-small font-semibold text-link underline underline-offset-4 hover:text-link-hover"
          >
            How cash on delivery works
          </Link>
        </div>
      </div>
    </section>
  );
}
