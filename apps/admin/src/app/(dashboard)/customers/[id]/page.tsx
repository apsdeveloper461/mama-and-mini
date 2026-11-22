import { ORDER_STATUS_LABELS, ORDER_STATUS_TONES, type AdminCustomer } from '@mm/contracts';
import { Breadcrumb, StatusPill, buttonVariants } from '@mm/ui/server';
import { formatDatePK, formatDateTimePK, formatPKR } from '@mm/utils';
import { Mail, MessageCircle, Phone } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import {
  CustomerActions,
  CustomerNoteForm,
} from '@/features/customers/components/customer-actions';
import { whatsappLink } from '@/features/orders/format';
import { ApiError, adminApiOrSignIn } from '@/lib/api';
import { can, getMe } from '@/lib/me';

type Props = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function loadCustomer(id: string): Promise<AdminCustomer> {
  if (!UUID.test(id)) notFound();
  try {
    return await adminApiOrSignIn<AdminCustomer>(`/v1/admin/customers/${id}`);
  } catch (error) {
    if (error instanceof ApiError && error.problem.status === 404) notFound();
    throw error;
  }
}

export async function generateMetadata({ params }: Props) {
  const customer = await loadCustomer((await params).id);
  return { title: customer.name };
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-line bg-surface p-4 sm:p-5">
      <h2 className="text-small font-semibold tracking-wide text-ink-muted uppercase">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-md bg-surface-muted p-3">
      <dt className="text-caption text-ink-muted">{label}</dt>
      <dd className="mt-1 text-h3 font-semibold text-ink tabular-nums">{value}</dd>
    </div>
  );
}

/** "+923001234567" from the displayed "0300 1234567" — only when contacts are visible. */
function e164(display: string): string {
  const digits = display.replace(/\D/g, '');
  return digits.startsWith('0') ? `+92${digits.slice(1)}` : `+${digits}`;
}

export default async function CustomerPage({ params }: Props) {
  const { id } = await params;
  const [me, customer] = await Promise.all([getMe(), loadCustomer(id)]);
  const { outcomes } = customer;
  const settled = outcomes.delivered + outcomes.cancelled + outcomes.returned;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <Breadcrumb
        linkComponent={Link}
        items={[{ label: 'Customers', href: '/customers' }, { label: customer.name }]}
      />
      <header>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-h1 font-semibold text-ink">{customer.name}</h1>
          {customer.status === 'disabled' ? (
            <StatusPill tone="neutral">Turned off</StatusPill>
          ) : null}
          {customer.codBlocked ? <StatusPill tone="danger">COD blocked</StatusPill> : null}
        </div>
        <p className="mt-1 text-small text-ink-muted">
          Customer since {formatDatePK(new Date(customer.createdAt))}
          {customer.lastLoginAt
            ? ` · last signed in ${formatDateTimePK(new Date(customer.lastLoginAt))}`
            : ''}
        </p>
        {customer.codBlocked && customer.codBlockReason ? (
          <p className="mt-2 rounded-md bg-danger-bg px-3 py-2 text-small text-danger">
            Cash on delivery blocked: {customer.codBlockReason}
          </p>
        ) : null}
      </header>

      <div className="grid gap-5 lg:grid-cols-[1fr_20rem]">
        <div className="flex flex-col gap-5">
          <Card title="Record">
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Orders" value={customer.orderCount} />
              <Stat label="Spent (delivered)" value={formatPKR(customer.spentMinor)} />
              <Stat label="Delivered" value={outcomes.delivered} />
              <Stat label="Cancelled or returned" value={outcomes.cancelled + outcomes.returned} />
            </dl>
            {settled > 0 ? (
              <p className="mt-3 text-meta text-ink-muted">
                {Math.round((outcomes.delivered / settled) * 100)}% of finished orders were
                delivered and paid.
              </p>
            ) : null}
          </Card>

          <Card title="Orders">
            {customer.orders.length === 0 ? (
              <p className="text-small text-ink-muted">No orders yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {customer.orders.map((order) => (
                  <li
                    key={order.orderNumber}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0"
                  >
                    <div>
                      <Link
                        href={`/orders/${order.orderNumber}`}
                        className="font-semibold text-ink underline-offset-4 hover:underline"
                      >
                        {order.orderNumber}
                      </Link>
                      <p className="text-caption text-ink-muted">
                        {formatDateTimePK(new Date(order.placedAt))}
                        {order.asGuest ? ' · as a guest' : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <StatusPill tone={ORDER_STATUS_TONES[order.status]}>
                        {ORDER_STATUS_LABELS[order.status]}
                      </StatusPill>
                      <span className="w-24 text-right font-medium text-ink tabular-nums">
                        {formatPKR(order.totalMinor)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Notes">
            <CustomerNoteForm id={customer.id} />
            {customer.notes.length > 0 ? (
              <ul className="mt-4 flex flex-col gap-3">
                {customer.notes.map((note) => (
                  <li key={note.id} className="rounded-md bg-surface-muted px-3 py-2 text-small">
                    <p className="whitespace-pre-line text-ink">{note.note}</p>
                    <p className="mt-1 text-caption text-ink-muted">
                      {note.author} · {formatDateTimePK(new Date(note.createdAt))}
                    </p>
                  </li>
                ))}
              </ul>
            ) : null}
          </Card>
        </div>

        <div className="flex flex-col gap-5">
          <Card title="Contact">
            <div className="flex flex-col gap-2 text-small">
              {customer.phone ? (
                customer.contactsVisible ? (
                  <a
                    href={`tel:${e164(customer.phone)}`}
                    className="inline-flex items-center gap-2 text-ink underline-offset-4 hover:underline"
                  >
                    <Phone aria-hidden className="size-4 text-ink-muted" /> {customer.phone}
                  </a>
                ) : (
                  <span className="inline-flex items-center gap-2 text-ink">
                    <Phone aria-hidden className="size-4 text-ink-muted" /> {customer.phone}
                  </span>
                )
              ) : null}
              <span className="inline-flex items-center gap-2 break-all text-ink">
                <Mail aria-hidden className="size-4 shrink-0 text-ink-muted" /> {customer.email}
              </span>
              <span className="text-caption text-ink-muted">
                {customer.emailVerified ? 'Email confirmed' : 'Email not confirmed yet'}
                {customer.marketingOptIn ? ' · happy to get offers' : ''}
              </span>
            </div>
            {customer.contactsVisible && customer.phone ? (
              <a
                href={whatsappLink(e164(customer.phone))}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonVariants({
                  variant: 'whatsapp',
                  size: 'sm',
                  className: 'mt-4 w-full',
                })}
              >
                <MessageCircle aria-hidden className="size-4 text-success" /> WhatsApp
              </a>
            ) : null}
            {!customer.contactsVisible ? (
              <p className="mt-3 text-caption text-ink-muted">
                Contact details are partly hidden for your role.
              </p>
            ) : null}
          </Card>

          <Card title="Account">
            <p className="mb-3 text-small text-ink-muted">
              {customer.activeSessions === 0
                ? 'Not signed in on any device.'
                : `Signed in on ${customer.activeSessions} ${customer.activeSessions === 1 ? 'device' : 'devices'}.`}
            </p>
            {can(me, 'customer:manage') ? (
              <CustomerActions
                key={`${customer.status}:${customer.codBlocked}`}
                customer={customer}
              />
            ) : (
              <p className="text-caption text-ink-muted">
                A store manager or owner can block cash on delivery or turn the account off.
              </p>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
