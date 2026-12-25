import type { AdminDashboard } from '@mm/contracts';
import { STORE_TIME_ZONE, formatPKR } from '@mm/utils';
import { AlertTriangle, ArrowRight, CheckCircle2, Circle } from 'lucide-react';
import Link from 'next/link';
import { adminApiOrSignIn } from '@/lib/api';
import { can, getMe } from '@/lib/me';

export const metadata = { title: 'Overview' };

type Setup = AdminDashboard['setup'];

const SETUP_STEPS: Array<{
  label: string;
  detail: string;
  href: string;
  done?: (setup: Setup) => boolean;
}> = [
  {
    label: 'Add your first products',
    detail: 'Create them one by one or import an HHC CSV.',
    href: '/products',
    done: (s) => s.hasProducts,
  },
  {
    label: 'Set delivery rates',
    detail: 'Rates start switched off so checkout stays closed until prices are set.',
    href: '/shipping',
    done: (s) => s.hasDeliveryRates,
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
    done: (s) => s.trustClaimsConfirmed,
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
    done: (s) => s.hasTeam,
  },
];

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

const weekday = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' }).format(
    new Date(`${iso}T00:00:00Z`),
  );

function Kpi({
  label,
  value,
  hint,
  href,
  alert,
}: {
  label: string;
  value: string;
  hint: string;
  href?: string;
  alert?: boolean;
}) {
  const body = (
    <>
      <p className="text-meta font-medium text-ink-muted">{label}</p>
      <p
        className={`mt-2 text-h2 font-semibold tabular-nums ${alert ? 'text-danger' : 'text-ink'}`}
      >
        {value}
      </p>
      <p className={`mt-1 text-caption ${alert ? 'text-danger' : 'text-ink-muted'}`}>{hint}</p>
    </>
  );
  return (
    <li>
      {href ? (
        <Link
          href={href}
          className="block h-full rounded-lg border border-line bg-surface p-4 transition-colors hover:border-ink"
        >
          {body}
        </Link>
      ) : (
        <div className="h-full rounded-lg border border-line bg-surface p-4">{body}</div>
      )}
    </li>
  );
}

/** Overview (docs/PLAN.md §3.5, §5.5): today's numbers, what needs attention, then setup. */
export default async function OverviewPage() {
  const me = await getMe();
  const data = can(me, 'dashboard:read')
    ? await adminApiOrSignIn<AdminDashboard>('/v1/admin/dashboard')
    : null;
  const canOrders = can(me, 'order:read');
  const canStock = can(me, 'inventory:read');

  const q = data?.queues;
  type Attention = { label: string; extra?: string; href: string; urgent?: boolean };
  const attention: Attention[] = [];
  if (data && q) {
    if (q.needsConfirmation > 0) {
      attention.push({
        label: `${q.needsConfirmation} awaiting confirmation`,
        ...(q.overdue > 0 ? { extra: `${q.overdue} over the target time`, urgent: true } : {}),
        href: '/orders?view=needs_confirmation',
      });
    }
    if (q.toPack > 0)
      attention.push({ label: `${q.toPack} to pack`, href: '/orders?view=to_pack' });
    if (q.toShip > 0) {
      attention.push({
        label: `${q.toShip} packed, waiting for the courier`,
        href: '/orders?view=to_ship',
      });
    }
    if (q.deliveryProblems > 0) {
      attention.push({
        label: `${q.deliveryProblems} failed ${q.deliveryProblems === 1 ? 'delivery' : 'deliveries'}`,
        href: '/orders?view=problems',
        urgent: true,
      });
    }
    if (q.returns > 0) {
      attention.push({ label: `${q.returns} in returns`, href: '/orders?view=returns' });
    }
    if (data.failedEmails > 0) {
      attention.push({
        label: `${data.failedEmails} customer ${data.failedEmails === 1 ? 'email' : 'emails'} failed this week`,
        extra: 'Check the order timelines and the email domain',
        href: '/orders',
        urgent: true,
      });
    }
  }
  const visibleAttention = canOrders ? [...attention] : [];
  if (data && data.pendingReviews > 0 && can(me, 'review:moderate')) {
    visibleAttention.push({
      label: `${data.pendingReviews} ${data.pendingReviews === 1 ? 'review' : 'reviews'} waiting for approval`,
      href: '/reviews',
    });
  }
  const weekTotal = data?.week.reduce((sum, day) => sum + day.bookedMinor, 0) ?? 0;
  const weekMax = Math.max(1, ...(data?.week.map((day) => day.orders) ?? [1]));
  const setupLeft = SETUP_STEPS.filter((step) => !(data && step.done?.(data.setup)));

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8">
      <div>
        <h1 className="font-display text-h1 font-extrabold text-ink">{greeting(new Date())}</h1>
        <p className="mt-1 text-small text-ink-muted">
          Here&apos;s where the store stands. Times are shown in Pakistan time.
        </p>
      </div>

      {data ? (
        <section aria-labelledby="kpi-heading">
          <h2 id="kpi-heading" className="sr-only">
            Key numbers
          </h2>
          <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
            <Kpi
              label="Orders today"
              value={String(data.today.orders)}
              hint={
                data.today.orders > 0
                  ? `${formatPKR(data.today.bookedMinor)} booked`
                  : 'None yet today'
              }
              href={canOrders ? '/orders' : undefined}
            />
            <Kpi
              label="Awaiting confirmation"
              value={String(q!.needsConfirmation)}
              hint={
                q!.overdue > 0
                  ? `${q!.overdue} over the target time`
                  : 'COD orders to call or WhatsApp'
              }
              href={canOrders ? '/orders?view=needs_confirmation' : undefined}
              alert={q!.overdue > 0}
            />
            <Kpi
              label="Booked value · 7 days"
              value={formatPKR(weekTotal)}
              hint="Before cancellations and refusals"
            />
            <Kpi
              label="Low-stock items"
              value={String(data.stock.low + data.stock.out)}
              hint={
                data.stock.out > 0 ? `${data.stock.out} sold out` : 'At or below their alert level'
              }
              href={canStock ? '/inventory?stock=low' : undefined}
              alert={data.stock.out > 0}
            />
          </ul>
        </section>
      ) : null}

      {data ? (
        <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
          <section
            aria-labelledby="attention-heading"
            className="rounded-lg border border-line bg-surface"
          >
            <h2
              id="attention-heading"
              className="border-b border-line px-5 py-4 text-h3 font-semibold text-ink"
            >
              Needs attention
            </h2>
            {visibleAttention.length === 0 ? (
              <p className="px-5 py-6 text-small text-ink-muted">
                {canOrders
                  ? 'All clear. Nothing is waiting on the team.'
                  : 'Order queues are shown to the order team.'}
              </p>
            ) : (
              <ul className="divide-y divide-line">
                {visibleAttention.map((item) => (
                  <li key={item.label}>
                    <Link
                      href={item.href}
                      className="flex items-center gap-3 px-5 py-3.5 transition-colors hover:bg-surface-muted"
                    >
                      {item.urgent ? (
                        <AlertTriangle aria-hidden className="size-5 shrink-0 text-danger" />
                      ) : (
                        <Circle aria-hidden className="size-5 shrink-0 text-line-input" />
                      )}
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="text-small font-semibold text-ink">{item.label}</span>
                        {item.extra ? (
                          <span
                            className={`text-meta ${item.urgent ? 'text-danger' : 'text-ink-muted'}`}
                          >
                            {item.extra}
                          </span>
                        ) : null}
                      </span>
                      <ArrowRight aria-hidden className="size-4 shrink-0 text-ink-muted" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section
            aria-labelledby="week-heading"
            className="rounded-lg border border-line bg-surface p-5"
          >
            <h2 id="week-heading" className="text-h3 font-semibold text-ink">
              Orders this week
            </h2>
            <p className="text-meta text-ink-muted">Orders placed each day, last 7 days.</p>
            <ol className="mt-5 flex h-36 items-end gap-2" aria-label="Orders per day">
              {data.week.map((day, index) => {
                const isToday = index === data.week.length - 1;
                return (
                  <li
                    key={day.date}
                    className="flex h-full flex-1 flex-col items-center justify-end gap-1.5"
                  >
                    <span className="text-caption font-medium text-ink tabular-nums">
                      {day.orders}
                    </span>
                    <span
                      aria-hidden
                      className={`w-full max-w-10 rounded-t-sm ${isToday ? 'bg-action' : 'bg-gray-200'}`}
                      style={{ height: `${Math.max(2, (day.orders / weekMax) * 100)}%` }}
                    />
                    <span className="text-caption text-ink-muted">
                      {isToday ? 'Today' : weekday(day.date)}
                    </span>
                    <span className="sr-only">
                      {day.orders} orders, {formatPKR(day.bookedMinor)}
                    </span>
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
      ) : null}

      {setupLeft.length > 0 ? (
        <section
          aria-labelledby="setup-heading"
          className="rounded-lg border border-line bg-surface"
        >
          <div className="border-b border-line px-5 py-4">
            <h2 id="setup-heading" className="text-h3 font-semibold text-ink">
              Get the store ready
            </h2>
            <p className="text-small text-ink-muted">
              Work through these before opening the store to customers.
            </p>
          </div>
          <ol className="divide-y divide-line">
            {SETUP_STEPS.map((step, index) => {
              const done = Boolean(data && step.done?.(data.setup));
              return (
                <li key={step.label}>
                  <Link
                    href={step.href}
                    className="flex items-start gap-4 px-5 py-4 transition-colors hover:bg-surface-muted"
                  >
                    {done ? (
                      <CheckCircle2 aria-hidden className="mt-0.5 size-5 shrink-0 text-success" />
                    ) : (
                      <Circle aria-hidden className="mt-0.5 size-5 shrink-0 text-line-input" />
                    )}
                    <span className="flex flex-col">
                      <span
                        className={`text-small font-semibold ${done ? 'text-ink-muted line-through' : 'text-ink'}`}
                      >
                        <span className="sr-only">
                          Step {index + 1}
                          {done ? ' (done)' : ''}:{' '}
                        </span>
                        {step.label}
                      </span>
                      <span className="text-meta text-ink-muted">{step.detail}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ol>
        </section>
      ) : null}
    </div>
  );
}
