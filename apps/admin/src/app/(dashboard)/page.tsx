import { STORE_TIME_ZONE } from '@mm/utils';
import { Circle } from 'lucide-react';
import Link from 'next/link';

export const metadata = { title: 'Overview' };

const SETUP_STEPS = [
  {
    label: 'Add your first products',
    detail: 'Create them one by one or import an HHC CSV.',
    href: '/products',
  },
  {
    label: 'Set delivery rates',
    detail: 'Rates start switched off so checkout stays closed until prices are set.',
    href: '/shipping',
  },
  {
    label: 'Add your WhatsApp number and support hours',
    detail: 'Shown in the footer and help links.',
    href: '/settings',
  },
  {
    label: 'Confirm your trust claims',
    detail: 'COD, open & check, returns — switch on only what you can deliver.',
    href: '/settings',
  },
  {
    label: 'Verify the email sending domain',
    detail: 'Needed before order emails reach customers.',
    href: '/settings',
  },
  {
    label: 'Invite your team',
    detail: 'Give each person their own account and the smallest role they need.',
    href: '/team',
  },
] as const;

const KPIS = [
  { label: 'Orders today', hint: 'Appears once orders arrive' },
  { label: 'Awaiting confirmation', hint: 'COD orders to call or WhatsApp' },
  { label: 'Booked value · 7 days', hint: 'Before cancellations and refusals' },
  { label: 'Low-stock items', hint: 'At or below their threshold' },
] as const;

function greeting(now: Date): string {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      hour: 'numeric',
      hour12: false,
      timeZone: STORE_TIME_ZONE,
    }).format(now),
  );
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/** Overview (docs/PLAN.md §5.5): a setup checklist for a new store, then KPIs and "needs attention". */
export default function OverviewPage() {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8">
      <div>
        <h1 className="font-display text-h1 font-semibold text-ink">{greeting(new Date())}</h1>
        <p className="mt-1 text-small text-ink-muted">
          Here&apos;s where the store stands. Times are shown in Pakistan time.
        </p>
      </div>

      <section aria-labelledby="kpi-heading">
        <h2 id="kpi-heading" className="sr-only">
          Key numbers
        </h2>
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
          {KPIS.map((kpi) => (
            <li key={kpi.label} className="rounded-lg border border-line bg-surface p-4">
              <p className="text-meta font-medium text-ink-muted">{kpi.label}</p>
              <p
                className="mt-2 text-h2 font-semibold text-ink tabular-nums"
                aria-label="No data yet"
              >
                —
              </p>
              <p className="mt-1 text-caption text-ink-muted">{kpi.hint}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="setup-heading" className="rounded-lg border border-line bg-surface">
        <div className="border-b border-line px-5 py-4">
          <h2 id="setup-heading" className="text-h3 font-semibold text-ink">
            Get the store ready
          </h2>
          <p className="text-small text-ink-muted">
            Work through these before opening the store to customers.
          </p>
        </div>
        <ol className="divide-y divide-line">
          {SETUP_STEPS.map((step, index) => (
            <li key={step.label}>
              <Link
                href={step.href}
                className="flex items-start gap-4 px-5 py-4 transition-colors hover:bg-surface-muted"
              >
                <Circle aria-hidden className="mt-0.5 size-5 shrink-0 text-line-input" />
                <span className="flex flex-col">
                  <span className="text-small font-semibold text-ink">
                    <span className="sr-only">Step {index + 1}: </span>
                    {step.label}
                  </span>
                  <span className="text-meta text-ink-muted">{step.detail}</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
